import type { Request, Response } from "express";
import { env } from "../../config/env.js";
import {
  platformRegisterSchema,
  platformLoginSchema,
} from "./platform-auth.validators.js";
import {
  registerPlatformUser,
  loginPlatformUser,
  refreshPlatformSession,
  revokePlatformRefreshToken,
  getPlatformMe,
  deletePlatformProfile,
} from "./platform-auth.service.js";
import { platformPasskeyService } from "./platform-passkey.service.js";
import {
  createOAuthAuthorizationUrl,
  handleOAuthCallback,
  type OAuthProvider,
} from "./platform-oauth.service.js";

function setPlatformRefreshCookie(res: Response, token: string) {
  res.cookie("platform_refresh_token", token, {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: "lax",
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
}

/* =========================
   REGISTER
========================= */
export async function registerPlatform(req: Request, res: Response) {
  const parsed = platformRegisterSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      error: { code: "VALIDATION_ERROR" },
    });
  }

  try {
    const result = await registerPlatformUser(parsed.data);
    setPlatformRefreshCookie(res, result.refreshToken);

    return res.status(201).json({
      status: "PLATFORM_USER_REGISTERED",
      user: result.user,
      accessToken: result.accessToken,
    });
  } catch (error: any) {
    return res.status(400).json({
      error: { code: error.message || "REGISTER_FAILED" },
    });
  }
}

/* =========================
   LOGIN
========================= */
export async function loginPlatform(req: Request, res: Response) {
  const parsed = platformLoginSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      error: { code: "VALIDATION_ERROR" },
    });
  }

  try {
    const result = await loginPlatformUser(parsed.data);
    setPlatformRefreshCookie(res, result.refreshToken);

    return res.status(200).json({
      status: "PLATFORM_SESSION_ISSUED",
      user: result.user,
      accessToken: result.accessToken,
    });
  } catch (error: any) {
    return res.status(401).json({
      error: { code: error.message || "LOGIN_FAILED" },
    });
  }
}

/* =========================
   CURRENT PROFILE
========================= */
export async function mePlatform(req: Request, res: Response) {
  try {
    if (!req.platformUser) {
      return res.status(401).json({
        error: { code: "UNAUTHORIZED" },
      });
    }

    const user = await getPlatformMe(req.platformUser.id);
    return res.status(200).json(user);
  } catch (error: any) {
    return res.status(404).json({
      error: { code: error.message },
    });
  }
}

/* =========================
   PASSKEY REGISTER OPTIONS
========================= */
export async function passkeyRegisterOptions(req: Request, res: Response) {
  try {
    if (!req.platformUser) {
      return res.status(401).json({
        error: { code: "UNAUTHORIZED" },
      });
    }

    const options = await platformPasskeyService.registerOptions(
      req.platformUser.id,
      req.platformUser.email
    );

    return res.status(200).json({ options });
  } catch (error: any) {
    return res.status(400).json({
      error: { code: error.message },
    });
  }
}

/* =========================
   PASSKEY REGISTER VERIFY
========================= */
export async function passkeyRegisterVerify(req: Request, res: Response) {
  try {
    if (!req.platformUser) {
      return res.status(401).json({
        error: { code: "UNAUTHORIZED" },
      });
    }

    await platformPasskeyService.registerVerify(
      req.platformUser.id,
      req.body.credential
    );

    return res.status(200).json({
      status: "PASSKEY_REGISTERED",
    });
  } catch (error: any) {
    return res.status(400).json({
      error: { code: error.message },
    });
  }
}

/* =========================
   PASSKEY LOGIN OPTIONS
========================= */
export async function passkeyLoginOptions(req: Request, res: Response) {
  try {
    const { email } = req.body;
    if (typeof email !== "string" || !email.trim()) {
      return res.status(400).json({
        error: { code: "VALIDATION_ERROR" },
      });
    }

    const result = await platformPasskeyService.loginOptions(email);
    return res.status(200).json(result);
  } catch (error: any) {
    return res.status(400).json({
      error: { code: error.message },
    });
  }
}

/* =========================
   PASSKEY LOGIN VERIFY
========================= */
export async function passkeyLoginVerify(req: Request, res: Response) {
  try {
    const { userId, credential } = req.body;
    if (typeof userId !== "string" || !credential) {
      return res.status(400).json({
        error: { code: "VALIDATION_ERROR" },
      });
    }

    const result = await platformPasskeyService.loginVerify(userId, credential);
    setPlatformRefreshCookie(res, result.refreshToken);

    return res.status(200).json({
      status: "PLATFORM_SESSION_ISSUED",
      accessToken: result.accessToken,
      user: result.user,
    });
  } catch (error: any) {
    return res.status(401).json({
      error: { code: error.message },
    });
  }
}

/* =========================
   REFRESH
========================= */
export async function refreshPlatform(req: Request, res: Response) {
  const token = req.cookies?.platform_refresh_token;

  if (!token) {
    return res.status(401).json({
      error: { code: "REFRESH_TOKEN_MISSING" },
    });
  }

  try {
    const result = await refreshPlatformSession(token);
    return res.status(200).json({
      accessToken: result.accessToken,
    });
  } catch (error: any) {
    return res.status(401).json({
      error: { code: error.message || "REFRESH_FAILED" },
    });
  }
}

/* =========================
   LOGOUT
========================= */
export async function logoutPlatform(req: Request, res: Response) {
  await revokePlatformRefreshToken(req.cookies?.platform_refresh_token);
  res.clearCookie("platform_refresh_token");

  return res.status(200).json({
    status: "LOGGED_OUT",
  });
}

/* =========================
   DELETE PROFILE
========================= */
export async function deletePlatform(req: Request, res: Response) {
  try {
    if (!req.platformUser) {
      return res.status(401).json({
        error: { code: "UNAUTHORIZED" },
      });
    }

    await deletePlatformProfile(req.platformUser.id);
    await revokePlatformRefreshToken(req.cookies?.platform_refresh_token);
    res.clearCookie("platform_refresh_token");

    return res.status(200).json({
      status: "PROFILE_DELETED",
    });
  } catch (error: any) {
    return res.status(400).json({
      error: { code: error.message || "DELETE_FAILED" },
    });
  }
}

/* =========================
   OAUTH (GOOGLE / GITHUB)
========================= */
function makeOAuthStart(provider: OAuthProvider) {
  return async (_req: Request, res: Response) => {
    const url = await createOAuthAuthorizationUrl(provider);
    return res.redirect(url);
  };
}

function makeOAuthCallback(provider: OAuthProvider) {
  return async (req: Request, res: Response) => {
    const code = typeof req.query.code === "string" ? req.query.code : "";
    const state = typeof req.query.state === "string" ? req.query.state : "";

    if (!code || !state) {
      return res.status(400).json({ error: "OAUTH_CODE_AND_STATE_REQUIRED" });
    }

    const result = await handleOAuthCallback(provider, code, state);
    setPlatformRefreshCookie(res, result.refreshToken);

    if (req.headers.accept?.includes("application/json")) {
      return res.status(200).json({
        status: "PLATFORM_SESSION_ISSUED",
        user: result.user,
        accessToken: result.accessToken,
      });
    }

    return res.redirect(
      `${env.APP_URL}/oauth/callback?accessToken=${encodeURIComponent(result.accessToken)}`
    );
  };
}

export const googleOAuthStart = makeOAuthStart("google");
export const googleOAuthCallback = makeOAuthCallback("google");
export const githubOAuthStart = makeOAuthStart("github");
export const githubOAuthCallback = makeOAuthCallback("github");
