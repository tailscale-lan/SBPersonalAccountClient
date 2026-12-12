import { useTranslation } from "react-i18next"
import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useBranding } from "@/hooks/use-branding";
import { Button } from "@/components/ui/Button/Button";
import { MaskText, Reveal } from "@/components/motion";
import { ArrowLeft } from "lucide-react";
import styles from "./NotFoundPage.module.scss";

export const NotFoundPage: React.FC = () => {
  const { t: tr } = useTranslation()
  const navigate = useNavigate();
  const { branding, isLoading: brandingLoading } = useBranding();
  const [imgError, setImgError] = useState(false);

  const mascotSrc = branding.mascot_not_found_url;

  return (
    <div className={styles.page}>
      <Reveal variant="fade-blur" eager className={styles.container}>
        {!brandingLoading && mascotSrc && !imgError && (
          <div className={styles.mascotWrap}>
            <img
              key={mascotSrc}
              src={mascotSrc}
              alt={tr("errors:pageNotFound")}
              className={styles.mascot}
              onError={() => setImgError(true)}
            />
          </div>
        )}

        <div className={styles.code}>
          <MaskText direction="up" duration={600}>
            404
          </MaskText>
        </div>

        <h1 className={styles.title}>{tr("errors:pageNotFound")}</h1>
        <p className={styles.subtitle}>{tr("errors:itLooksLikeYouFollowedAnOutdatedLink")}</p>

        <Button
          variant="gradient"
          size="lg"
          icon={<ArrowLeft size={17} />}
          onClick={() => navigate("/profile")}
        >{tr("errors:backToProfile")}</Button>
      </Reveal>
    </div>
  );
};
