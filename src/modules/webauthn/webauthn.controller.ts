// src/modules/webauthn/webauthn.controller.ts
import { Request, Response, NextFunction } from "express";
import { WebAuthnService } from "./webauthn.service.js";
import { tokenService } from "../../services/token.service.js";
import { sessionService } from "../../services/session.service.js";
import { resolveUserTenantClaims } from "../../services/sentinelAuth.service.js";
import { assertProviderEnabled } from "../projects/projects.config.js";

const service = new WebAuthnService();
const REFRESH_TTL_SECONDS = 30 * 24 * 60 * 60;

export class WebAuthnController {
  async registerOptions(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.project || !req.user) {
        res.status(401).json({ error: "UNAUTHORIZED" });
        return;
      }
      assertProviderEnabled(req.project.authConfig, "passkeys");

      const options = await service.generateRegisterOptions(
        req.project.id,
        req.user.id
      );

      res.json({ options });
    } catch (err) {
      next(err);
    }
  }

  async registerVerify(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.project || !req.user) {
        res.status(401).json({ error: "UNAUTHORIZED" });
        return;
      }
      assertProviderEnabled(req.project.authConfig, "passkeys");

      await service.verifyRegister(
        req.project.id,
        req.user.id,
        req.body.credential,
        typeof req.headers.origin === "string" ? req.headers.origin : undefined
      );

      res.status(204).send();
    } catch (err) {
      next(err);
    }
  }

  async loginOptions(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.project) {
        res.status(401).json({ error: "PROJECT_CONTEXT_REQUIRED" });
        return;
      }
      assertProviderEnabled(req.project.authConfig, "passkeys");

      const { identifier } = req.body;
      if (typeof identifier !== "string") {
        res.status(400).json({ error: "IDENTIFIER_REQUIRED" });
        return;
      }

      const { options, userId } = await service.generateLoginOptions(
        req.project.id,
        identifier
      );

      res.json({ options, userId });
    } catch (err) {
      next(err);
    }
  }

  async loginVerify(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.project) {
        res.status(401).json({ error: "PROJECT_CONTEXT_REQUIRED" });
        return;
      }
      assertProviderEnabled(req.project.authConfig, "passkeys");

      const { credential } = req.body;
      if (!credential) {
        res.status(400).json({ error: "CREDENTIAL_REQUIRED" });
        return;
      }

      const { userId, sessionId } = await service.verifyLogin(
        req.project.id,
        credential,
        typeof req.headers.origin === "string" ? req.headers.origin : undefined,
        req.ip,
        req.headers["user-agent"]
      );

      const tenantClaims = await resolveUserTenantClaims(
        userId,
        req.project.id
      );

      const accessToken = tokenService.createAccessToken({
        sub: userId,
        sessionId,
        projectId: req.project.id,
        ...tenantClaims,
        mfaVerified: true,
      });

      const refreshToken = tokenService.createRefreshToken(sessionId);
      await sessionService.storeRefreshToken(
        sessionId,
        refreshToken,
        REFRESH_TTL_SECONDS
      );

      res.status(200).json({
        accessToken,
        refreshToken,
        sessionId,
      });
    } catch (err) {
      next(err);
    }
  }
}
