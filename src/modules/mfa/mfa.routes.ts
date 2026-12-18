import { Router } from "express";
import {
  sendEmailOtp,
  verifyEmailOtp,
  setupTotp,
  verifyTotp,
  disableMfa,
} from "./mfa.controller.js";
import { rateLimit } from "../../middlewares/rateLimit.js";

const router = Router();

const mfaRateLimit = rateLimit({
  keyPrefix: "mfa",
  limit: 10,
  windowSeconds: 60,
});

router.post("/email/send", mfaRateLimit, sendEmailOtp);
router.post("/email/verify", mfaRateLimit, verifyEmailOtp);
router.post("/totp/setup", mfaRateLimit, setupTotp);
router.post("/totp/verify", mfaRateLimit, verifyTotp);
router.post("/disable", mfaRateLimit, disableMfa);

export default router;
