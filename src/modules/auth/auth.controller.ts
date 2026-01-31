import { prisma } from "../../config/prisma";
import { passwordService } from "../../services/password.service";
import { tokenService } from "../../services/token.service";
import { sessionService } from "../../services/session.service";
import { mfaService } from "../mfa/mfa.service";

export const login = async (req, res) => {
  const { email, password } = req.body;
  const projectId = req.project.id;

  const user = await prisma.user.findFirst({
    where: { email, projectId }
  });

  if (!user) return res.status(401).json({ error: "INVALID_CREDENTIALS" });
  if (user.isBanned) return res.status(403).json({ error: "USER_BANNED" });

  const valid = await passwordService.verify(password, user.passwordHash);
  if (!valid) return res.status(401).json({ error: "INVALID_CREDENTIALS" });

  const mfaRequired = await mfaService.isMfaRequired(user.id);

  if (mfaRequired) {
    return res.status(200).json({
      status: "MFA_REQUIRED",
      userId: user.id
    });
  }

  // issue tokens
  const { session, accessToken, refreshToken } = await issueSession(user, req);

  return res.status(200).json({
    status: "SESSION_ISSUED",
    accessToken,
    refreshToken,
    session
  });
  async function issueSession(user, req) {
  const { token: refreshToken, hash: refreshHash } = tokenService.createRefreshToken();

  const session = await sessionService.create(
    user.id,
    refreshHash,
    req.ip,
    req.headers["user-agent"]
  );

  const accessToken = tokenService.createAccessToken(user.id, session.id);

  return { session, accessToken, refreshToken };
}

};
