// src/modules/projects/projects.config.ts

import { z } from "zod";
import { encryptSecret } from "../../shared/crypto/encryption.js";
import { AppError } from "../../shared/errors.js";

const oauthProviderInputSchema = z.object({
  enabled: z.boolean().optional(),
  clientId: z.string().min(1).optional(),
  clientSecret: z.string().min(1).optional(),
});

export const updateProjectConfigSchema = z.object({
  authConfig: z
    .object({
      providers: z
        .object({
          password: z.boolean().optional(),
          magicLink: z.boolean().optional(),
          passkeys: z.boolean().optional(),
          google: oauthProviderInputSchema.optional(),
          github: oauthProviderInputSchema.optional(),
        })
        .optional(),
      mfa: z
        .object({
          totp: z.boolean().optional(),
          emailOtp: z.boolean().optional(),
          required: z.boolean().optional(),
        })
        .optional(),
    })
    .optional(),
  uiConfig: z
    .object({
      theme: z.enum(["light", "dark", "system"]).optional(),
      layout: z.enum(["card", "split", "minimal"]).optional(),
      primaryColor: z.string().min(1).max(32).optional(),
      backgroundColor: z.string().min(1).max(32).optional(),
      borderRadius: z.string().min(1).max(24).optional(),
      logoUrl: z.string().url().nullable().optional(),
      appName: z.string().min(1).max(80).optional(),
      termsUrl: z.string().url().nullable().optional(),
      privacyUrl: z.string().url().nullable().optional(),
    })
    .optional(),
});

export type UpdateProjectConfigInput = z.infer<typeof updateProjectConfigSchema>;

export interface StoredOAuthProviderConfig {
  enabled: boolean;
  clientId?: string;
  clientSecretEnc?: string;
}

export interface StoredAuthConfig {
  providers: {
    password: boolean;
    magicLink: boolean;
    passkeys: boolean;
    google: StoredOAuthProviderConfig;
    github: StoredOAuthProviderConfig;
  };
  mfa: {
    totp: boolean;
    emailOtp: boolean;
    required: boolean;
  };
}

export interface UiConfig {
  theme: "light" | "dark" | "system";
  layout: "card" | "split" | "minimal";
  primaryColor: string;
  backgroundColor?: string;
  borderRadius: string;
  logoUrl?: string | null;
  appName?: string;
  termsUrl?: string | null;
  privacyUrl?: string | null;
}

export const DEFAULT_AUTH_CONFIG: StoredAuthConfig = {
  providers: {
    password: true,
    magicLink: true,
    passkeys: true,
    google: { enabled: false },
    github: { enabled: false },
  },
  mfa: {
    totp: true,
    emailOtp: true,
    required: false,
  },
};

export const DEFAULT_UI_CONFIG: UiConfig = {
  theme: "system",
  layout: "card",
  primaryColor: "#4f46e5",
  borderRadius: "10px",
};

function mergeOAuthProvider(
  current: StoredOAuthProviderConfig,
  incoming?: z.infer<typeof oauthProviderInputSchema>
): StoredOAuthProviderConfig {
  if (!incoming) return current;
  return {
    enabled: incoming.enabled ?? current.enabled,
    ...(incoming.clientId !== undefined
      ? { clientId: incoming.clientId }
      : current.clientId !== undefined
        ? { clientId: current.clientId }
        : {}),
    ...(incoming.clientSecret !== undefined
      ? { clientSecretEnc: encryptSecret(incoming.clientSecret) }
      : current.clientSecretEnc !== undefined
        ? { clientSecretEnc: current.clientSecretEnc }
        : {}),
  };
}

export function resolveAuthConfig(raw: unknown): StoredAuthConfig {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const providers = (obj.providers && typeof obj.providers === "object"
    ? obj.providers
    : {}) as Record<string, any>;
  const mfa = (obj.mfa && typeof obj.mfa === "object" ? obj.mfa : {}) as Record<
    string,
    any
  >;

  return {
    providers: {
      password:
        typeof providers.password === "boolean"
          ? providers.password
          : DEFAULT_AUTH_CONFIG.providers.password,
      magicLink:
        typeof providers.magicLink === "boolean"
          ? providers.magicLink
          : DEFAULT_AUTH_CONFIG.providers.magicLink,
      passkeys:
        typeof providers.passkeys === "boolean"
          ? providers.passkeys
          : DEFAULT_AUTH_CONFIG.providers.passkeys,
      google: {
        enabled: Boolean(providers.google?.enabled),
        ...(typeof providers.google?.clientId === "string"
          ? { clientId: providers.google.clientId }
          : {}),
        ...(typeof providers.google?.clientSecretEnc === "string"
          ? { clientSecretEnc: providers.google.clientSecretEnc }
          : {}),
      },
      github: {
        enabled: Boolean(providers.github?.enabled),
        ...(typeof providers.github?.clientId === "string"
          ? { clientId: providers.github.clientId }
          : {}),
        ...(typeof providers.github?.clientSecretEnc === "string"
          ? { clientSecretEnc: providers.github.clientSecretEnc }
          : {}),
      },
    },
    mfa: {
      totp:
        typeof mfa.totp === "boolean" ? mfa.totp : DEFAULT_AUTH_CONFIG.mfa.totp,
      emailOtp:
        typeof mfa.emailOtp === "boolean"
          ? mfa.emailOtp
          : DEFAULT_AUTH_CONFIG.mfa.emailOtp,
      required:
        typeof mfa.required === "boolean"
          ? mfa.required
          : DEFAULT_AUTH_CONFIG.mfa.required,
    },
  };
}

export function resolveUiConfig(raw: unknown): UiConfig {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  return {
    theme:
      obj.theme === "light" || obj.theme === "dark" || obj.theme === "system"
        ? obj.theme
        : DEFAULT_UI_CONFIG.theme,
    layout:
      obj.layout === "card" || obj.layout === "split" || obj.layout === "minimal"
        ? obj.layout
        : DEFAULT_UI_CONFIG.layout,
    primaryColor:
      typeof obj.primaryColor === "string" && obj.primaryColor.trim()
        ? obj.primaryColor
        : DEFAULT_UI_CONFIG.primaryColor,
    borderRadius:
      typeof obj.borderRadius === "string" && obj.borderRadius.trim()
        ? obj.borderRadius
        : DEFAULT_UI_CONFIG.borderRadius,
    ...(typeof obj.backgroundColor === "string"
      ? { backgroundColor: obj.backgroundColor }
      : {}),
    ...(obj.logoUrl !== undefined ? { logoUrl: obj.logoUrl } : {}),
    ...(typeof obj.appName === "string" ? { appName: obj.appName } : {}),
    ...(obj.termsUrl !== undefined ? { termsUrl: obj.termsUrl } : {}),
    ...(obj.privacyUrl !== undefined ? { privacyUrl: obj.privacyUrl } : {}),
  };
}

export function mergeAuthConfig(
  existingRaw: unknown,
  incoming?: UpdateProjectConfigInput["authConfig"]
): StoredAuthConfig {
  const current = resolveAuthConfig(existingRaw);
  if (!incoming) return current;

  return {
    providers: {
      password: incoming.providers?.password ?? current.providers.password,
      magicLink: incoming.providers?.magicLink ?? current.providers.magicLink,
      passkeys: incoming.providers?.passkeys ?? current.providers.passkeys,
      google: mergeOAuthProvider(
        current.providers.google,
        incoming.providers?.google
      ),
      github: mergeOAuthProvider(
        current.providers.github,
        incoming.providers?.github
      ),
    },
    mfa: {
      totp: incoming.mfa?.totp ?? current.mfa.totp,
      emailOtp: incoming.mfa?.emailOtp ?? current.mfa.emailOtp,
      required: incoming.mfa?.required ?? current.mfa.required,
    },
  };
}

export function mergeUiConfig(
  existingRaw: unknown,
  incoming?: UpdateProjectConfigInput["uiConfig"]
): UiConfig {
  const current = resolveUiConfig(existingRaw);
  if (!incoming) return current;
  return {
    ...current,
    ...Object.fromEntries(
      Object.entries(incoming).filter(([, v]) => v !== undefined)
    ),
  } as UiConfig;
}

export function toPublicProjectConfig(project: {
  id?: string;
  name: string;
  allowedOrigins: unknown;
  authConfig: unknown;
  uiConfig: unknown;
}) {
  const auth = resolveAuthConfig(project.authConfig);
  const ui = resolveUiConfig(project.uiConfig);

  return {
    ...(project.id ? { id: project.id } : {}),
    name: project.name,
    allowedOrigins: Array.isArray(project.allowedOrigins)
      ? project.allowedOrigins.filter((o): o is string => typeof o === "string")
      : [],
    providers: {
      password: auth.providers.password,
      magicLink: auth.providers.magicLink,
      passkeys: auth.providers.passkeys,
      google: {
        enabled: auth.providers.google.enabled,
        ...(auth.providers.google.clientId
          ? { clientId: auth.providers.google.clientId }
          : {}),
      },
      github: {
        enabled: auth.providers.github.enabled,
        ...(auth.providers.github.clientId
          ? { clientId: auth.providers.github.clientId }
          : {}),
      },
    },
    mfa: auth.mfa,
    ui,
  };
}

export function assertProviderEnabled(
  authConfigRaw: unknown,
  provider: "password" | "magicLink" | "passkeys" | "totp" | "emailOtp"
): void {
  const cfg = resolveAuthConfig(authConfigRaw);
  if (provider === "totp" || provider === "emailOtp") {
    if (!cfg.mfa[provider]) {
      throw new AppError("PROVIDER_DISABLED", 403);
    }
    return;
  }
  if (!cfg.providers[provider]) {
    throw new AppError("PROVIDER_DISABLED", 403);
  }
}
