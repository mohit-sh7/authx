// src/modules/mfa/mfa.types.ts

import type { MfaType } from "@prisma/client";

/**
 * MFA method exposed to clients (safe subset)
 */
export interface MfaMethodResponse {
  id: string;
  type: MfaType;
  createdAt: Date;
  verified: boolean;
}

/**
 * Request body to begin TOTP setup
 */
export interface SetupTotpResponse {
  secret: string;
}

/**
 * Request body to verify TOTP
 */
export interface VerifyTotpInput {
  code: string;
}

/**
 * Request body to send Email OTP
 */
export interface SendEmailOtpResponse {
  status: "OTP_SENT";
}

/**
 * Request body to verify Email OTP
 */
export interface VerifyEmailOtpInput {
  code: string;
}

/**
 * Disable MFA method input
 */
export interface DisableMfaInput {
  type: MfaType;
}