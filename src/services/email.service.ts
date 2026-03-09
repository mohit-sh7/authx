// src/services/email.service.ts

import nodemailer from "nodemailer";
import { env } from "../config/env.js";

const transporter = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  secure: env.SMTP_PORT === 465,
  auth: {
    user: env.SMTP_USER,
    pass: env.SMTP_PASS,
  },
});

/**
 * Low-level send function
 */
async function sendEmail(params: {
  to: string;
  subject: string;
  html: string;
  text?: string;
}) {
  if (env.NODE_ENV === "development") {
    console.log("📧 DEV EMAIL");
    console.log("To:", params.to);
    console.log("Subject:", params.subject);
    console.log("Content:", params.text ?? params.html);
    return;
  }

  await transporter.sendMail({
    from: env.SMTP_FROM,
    to: params.to,
    subject: params.subject,
    text: params.text,
    html: params.html,
  });
}

export const emailService = {
  async sendOtp(to: string, otp: string) {
    await sendEmail({
      to,
      subject: "Your verification code",
      text: `Your verification code is: ${otp}`,
      html: `
        <div style="font-family:sans-serif">
          <h2>Verification Code</h2>
          <p>Your code is:</p>
          <h1 style="letter-spacing:4px">${otp}</h1>
          <p>This code expires in 10 minutes.</p>
        </div>
      `,
    });
  },

  async sendMagicLink(to: string, link: string) {
    await sendEmail({
      to,
      subject: "Your magic login link",
      text: `Click to login: ${link}`,
      html: `
        <div style="font-family:sans-serif">
          <h2>Login to your account</h2>
          <p>
            <a href="${link}" 
               style="padding:12px 18px;background:black;color:white;text-decoration:none;border-radius:6px">
              Login
            </a>
          </p>
          <p>This link expires in 15 minutes.</p>
        </div>
      `,
    });
  },

  async sendPasswordReset(to: string, link: string) {
    await sendEmail({
      to,
      subject: "Reset your password",
      text: `Reset password: ${link}`,
      html: `
        <div style="font-family:sans-serif">
          <h2>Password Reset</h2>
          <p>
            <a href="${link}"
               style="padding:12px 18px;background:#c62828;color:white;text-decoration:none;border-radius:6px">
              Reset Password
            </a>
          </p>
          <p>If you didn't request this, ignore this email.</p>
        </div>
      `,
    });
  },
};