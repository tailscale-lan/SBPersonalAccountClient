import { translate } from "./index";

const codes = new Map([
  ["invalid login or password", "AUTH_INVALID_CREDENTIALS"],
  ["authentication required", "AUTH_REQUIRED"],
  ["totp required", "AUTH_TOTP_REQUIRED"],
  ["invalid totp", "AUTH_TOTP_INVALID"],
  ["totp_setup_required", "AUTH_TOTP_SETUP_REQUIRED"],
]);

export function errorCode(detail: string, code?: string) {
  return code ?? codes.get(detail);
}

export function errorMessage(detail: string, code?: string) {
  const key = errorCode(detail, code);
  return key && [...codes.values()].includes(key) ? translate("errors:" + key) : detail;
}
