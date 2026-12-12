import { localizeNode, useSbuiLocale } from "@unvislate/sbui-sdk/components/locale"
import { getLocale, translate } from "@/i18n"
import { useTranslation } from "react-i18next"
import React, { useMemo, useState } from "react";
import { toast } from "sonner";
import { Dialog } from "@unvislate/sbui-sdk/components/dialog";
import type { UserService } from "@/api/types";
import { formatDate } from "@/lib/format";
import {
  ClientSchemaNode,
  type ExtendedSchemaNode,
  type OrderManifest,
  type SchemaActionHandler,
} from "./SbuiOrderForm";

function readDotPath(obj: Record<string, unknown>, path: string): unknown {
  const parts = path.split(".");
  let current: unknown = obj;
  for (const part of parts) {
    if (current && typeof current === "object" && part in current) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return current;
}

function interpolateString(raw: string, ctx: Record<string, unknown>): string {
  return raw.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_match, expr: string) => {
    const resolved = readDotPath(ctx, expr);
    if (resolved === undefined || resolved === null) return "";
    if (typeof resolved === "object") return JSON.stringify(resolved);
    return String(resolved);
  });
}

function interpolateNode(
  node: ExtendedSchemaNode,
  ctx: Record<string, unknown>, locale: string
): ExtendedSchemaNode {
  const clone: Record<string, unknown> = { ...localizeNode(node, locale) };
  const templateKeys = [
    "content",
    "value",
    "url",
    "label",
    "header",
    "footer",
    "logo",
    "copy_value",
    "placeholder",
    "title",
    "description",
  ];
  for (const key of templateKeys) {
    if (typeof clone[key] === "string") {
      clone[key] = interpolateString(clone[key] as string, ctx);
    }
  }
  if (clone.props && typeof clone.props === "object" && !Array.isArray(clone.props)) {
    const interpolatedProps: Record<string, unknown> = { ...(clone.props as Record<string, unknown>) };
    for (const key of templateKeys) {
      if (typeof interpolatedProps[key] === "string") {
        interpolatedProps[key] = interpolateString(interpolatedProps[key] as string, ctx);
      }
    }
    clone.props = interpolatedProps;
    if (clone.value === undefined && interpolatedProps.value !== undefined) {
      clone.value = interpolatedProps.value as string;
    }
    if (clone.label === undefined && interpolatedProps.label !== undefined) {
      clone.label = interpolatedProps.label as string;
    }
    if (clone.size === undefined && interpolatedProps.size !== undefined) {
      clone.size = interpolatedProps.size as number;
    }
    if (clone.logo === undefined && interpolatedProps.logo !== undefined) {
      clone.logo = interpolatedProps.logo as "UNVI" | "UNVIDark" | "UNVILight" | string;
    }
    if (clone.plateRadius === undefined && interpolatedProps.plateRadius !== undefined) {
      clone.plateRadius = interpolatedProps.plateRadius as number;
    }
    if (clone.qrStyle === undefined && interpolatedProps.qrStyle !== undefined) {
      clone.qrStyle = interpolatedProps.qrStyle as "liquid" | "rounded" | "classic";
    }
  }
  if (Array.isArray(clone.children)) {
    clone.children = (clone.children as ExtendedSchemaNode[]).map((child) =>
      interpolateNode(child, ctx, locale)
    );
  }
  return clone as unknown as ExtendedSchemaNode;
}

function findDialogNode(
  node: ExtendedSchemaNode,
  dialogId: string
): (ExtendedSchemaNode & { title?: string; description?: string; children?: ExtendedSchemaNode[] }) | null {
  const obj = node as unknown as {
    type?: string;
    dialogId?: string;
    id?: string;
    title?: string;
    description?: string;
    children?: ExtendedSchemaNode[];
  };
  if (obj && typeof obj === "object" && obj.type === "dialog" && (obj.dialogId === dialogId || obj.id === dialogId)) {
    return node as unknown as ExtendedSchemaNode & { title?: string; description?: string; children?: ExtendedSchemaNode[] };
  }
  if (Array.isArray(obj.children)) {
    for (const child of obj.children) {
      const found = findDialogNode(child, dialogId);
      if (found) return found;
    }
  }
  return null;
}

export function extractServiceViewSchema(
  svc: UserService,
  catalogManifest?: OrderManifest | null
): {
  viewSchema: ExtendedSchemaNode | null;
  triggerLabel: string;
  hideKey: boolean;
} {
  const pub = (svc.public_data || {}) as Record<string, unknown>;
  const pubSchema = (pub.view_layout || pub.view_manifest || pub.view_form) as
    | ExtendedSchemaNode
    | undefined;
  const manifestSchema = (catalogManifest?.view_layout ||
    catalogManifest?.view_manifest ||
    catalogManifest?.view_form ||
    catalogManifest?.service_view) as ExtendedSchemaNode | undefined;

  const viewSchema =
    pubSchema && typeof pubSchema === "object"
      ? pubSchema
      : manifestSchema && typeof manifestSchema === "object"
        ? manifestSchema
        : null;

  const manifestLabel = catalogManifest?.view_trigger_label
    ? localizeNode(
        { label: catalogManifest.view_trigger_label, i18n: { label: catalogManifest.i18n?.view_trigger_label } },
        getLocale()
      ).label
    : null;
  const triggerLabel =
    (typeof pub.view_trigger_label === "string" && pub.view_trigger_label) ||
    manifestLabel ||
    translate("sdui:grantAccess");

  const hideKey = Boolean(pub.hide_key ?? catalogManifest?.hide_key);

  return { viewSchema, triggerLabel, hideKey };
}

function isSafeActionUrl(url?: string): boolean {
  if (!url) return false;
  return /^(https?:\/\/|v2raytun:\/\/|happ:\/\/|hiddify:\/\/|streisand:\/\/)/i.test(
    url.trim()
  );
}

export interface SbuiManifestViewProps {
  schema: ExtendedSchemaNode;
  service: UserService;
  serviceTitle: string;
  extractedKey?: string | null;
  instruction?: string | null;
  onOpenInstruction?: () => void;
  onServiceAction?: (actionKey: string) => void;
}

export const SbuiManifestView: React.FC<SbuiManifestViewProps> = ({
  schema,
  service,
  serviceTitle,
  extractedKey,
  instruction,
  onOpenInstruction,
  onServiceAction,
}) => {
  const { t: tr } = useTranslation()
  const [formState, setFormState] = useState<Record<string, unknown>>({});
  const [activeDialogNode, setActiveDialogNode] = useState<{
    title?: string;
    description?: string;
    children?: ExtendedSchemaNode[];
  } | null>(null);

  const templateContext = useMemo<Record<string, unknown>>(() => {
    const pub = (service.public_data || {}) as Record<string, unknown>;
    const cfg = (service.order_config || {}) as Record<string, unknown>;
    return {
      ...pub,
      public: pub,
      public_data: pub,
      order_config: cfg,
      key: extractedKey ?? pub.key ?? "",
      instruction_md: instruction ?? pub.instruction_md ?? "",
      id: service.id,
      status: service.status,
      expires_at: service.expires_at ? formatDate(service.expires_at) : tr("sdui:noExpiry"),
      service: {
        id: service.service_id,
        name: serviceTitle,
      },
      order: {
        id: service.id,
        status: service.status,
        created_at: formatDate(service.created_at),
        expires_at: service.expires_at ? formatDate(service.expires_at) : tr("sdui:noExpiry"),
      },
    };
  }, [tr, service, serviceTitle, extractedKey, instruction]);

  const { locale } = useSbuiLocale()
  const resolvedSchema = useMemo(
    () => interpolateNode(schema, templateContext, locale),
    [schema, templateContext, locale]
  );

  const handleAction: SchemaActionHandler = async (action, payload) => {
    if (action === "copy") {
      const targetVal = payload?.copyValue || payload?.url || "";
      if (!targetVal) return;
      try {
        await navigator.clipboard.writeText(targetVal);
        toast.success(tr("sdui:copiedToClipboard"));
      } catch {
        toast.error(tr("common:failedToCopy"));
      }
      return;
    }

    if (action === "link" && payload?.url) {
      if (isSafeActionUrl(payload.url)) {
        window.open(payload.url, "_blank", "noopener,noreferrer");
      } else {
        toast.error(tr("sdui:invalidLink"));
      }
      return;
    }

    if (action === "instruction" || action === "markdown") {
      onOpenInstruction?.();
      return;
    }

    if (action.startsWith("custom.")) {
      onServiceAction?.(action);
      return;
    }

    if (action === "dialog_open") {
      if (payload?.dialogId) {
        if (payload.dialogId === "instruction" || payload.dialogId === "instruction_md") {
          onOpenInstruction?.();
          return;
        }
        const found = findDialogNode(resolvedSchema, payload.dialogId);
        if (found) {
          setActiveDialogNode(found);
          return;
        }
      }
      onOpenInstruction?.();
      return;
    }
  };

  return (
    <div className="sbui-view-scope">
      <ClientSchemaNode
        node={resolvedSchema}
        formData={formState}
        onFormChange={(field, val) =>
          setFormState((prev) => ({ ...prev, [field]: val }))
        }
        onAction={handleAction}
      />

      {activeDialogNode && (
        <Dialog
          open={true}
          onClose={() => setActiveDialogNode(null)}
          title={activeDialogNode.title || tr("sdui:information")}
          description={activeDialogNode.description}
        >
          {Array.isArray(activeDialogNode.children) &&
            activeDialogNode.children.map((child, idx) => (
              <ClientSchemaNode
                key={(child as unknown as { id?: string }).id || idx}
                node={child}
                formData={formState}
                onFormChange={(field, val) =>
                  setFormState((prev) => ({ ...prev, [field]: val }))
                }
                onAction={handleAction}
              />
            ))}
        </Dialog>
      )}
    </div>
  );
};
