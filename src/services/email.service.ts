// src/services/email.service.ts

import nodemailer from "nodemailer";
import { env } from "../config/env.js";

const transporter =
  !env.DISABLE_EMAIL && env.SMTP_HOST
    ? nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_PORT === 465,
        auth: {
          user: env.SMTP_USER,
          pass: env.SMTP_PASS,
        },
      })
    : null;

if (transporter && env.NODE_ENV !== "test") {
  transporter
    .verify()
    .then(() => {
      console.log("SMTP server ready");
    })
    .catch((err) => {
      console.error("SMTP connection failed", err.message);
    });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function sendEmail(params: {
  to: string;
  subject: string;
  html: string;
  text?: string;
}) {
  if (env.DISABLE_EMAIL || !transporter) {
    if (env.NODE_ENV === "development") {
      console.log("\n[DEV EMAIL]");
      console.log("To:", params.to);
      console.log("Subject:", params.subject);
      console.log("Content:", params.text ?? params.html);
      console.log("--------------\n");
    }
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

function baseTemplate(content: string) {
  return `
  <div style="font-family: system-ui, sans-serif; max-width: 520px; margin: auto; padding: 20px;">
    <h2 style="margin-bottom:16px">AuthX</h2>
    ${content}
    <hr style="margin-top:24px"/>
    <p style="font-size:12px; color:#888;">
      If you did not request this email, you can safely ignore it.
    </p>
  </div>
  `;
}

export const emailService = {
  async sendOtp(to: string, otp: string) {
    const safeOtp = escapeHtml(otp);
    const content = `
      <p>Your verification code is:</p>
      <h1 style="letter-spacing:4px;">${safeOtp}</h1>
      <p>This code expires in <b>10 minutes</b>.</p>
    `;

    await sendEmail({
      to,
      subject: "Your verification code",
      text: `Your verification code is ${otp}`,
      html: baseTemplate(content),
    });
  },

  async sendMagicLink(to: string, link: string) {
    const safeLink = escapeHtml(link);
    const content = `
      <p>Click the button below to login:</p>
      <a href="${safeLink}" style="padding:12px 20px;background:black;color:white;text-decoration:none;border-radius:6px;display:inline-block;">
        Login
      </a>
      <p>This link expires in <b>15 minutes</b>.</p>
    `;

    await sendEmail({
      to,
      subject: "Your magic login link",
      text: `Login using this link: ${link}`,
      html: baseTemplate(content),
    });
  },

  async sendPasswordReset(to: string, link: string) {
    const safeLink = escapeHtml(link);
    const content = `
      <p>Reset your password:</p>
      <a href="${safeLink}" style="padding:12px 20px;background:#c62828;color:white;text-decoration:none;border-radius:6px;display:inline-block;">
        Reset Password
      </a>
      <p>This link expires in <b>15 minutes</b>.</p>
    `;

    await sendEmail({
      to,
      subject: "Reset your password",
      text: `Reset password: ${link}`,
      html: baseTemplate(content),
    });
  },

  async sendWelcomeEmail(to: string, name?: string) {
    const safeName = escapeHtml(name || "there");
    const content = `
      <p>Hi ${safeName},</p>
      <p>Welcome to <b>AuthX</b></p>
      <p>Your account has been created successfully.</p>
    `;

    await sendEmail({
      to,
      subject: "Welcome to AuthX",
      text: "Welcome to AuthX! Your account has been created successfully.",
      html: baseTemplate(content),
    });
  },

  async sendOrganizationInvite(
    to: string,
    inviterName: string,
    orgName: string,
    inviteLink: string
  ) {
    const safeInviter = escapeHtml(inviterName);
    const safeOrg = escapeHtml(orgName);
    const safeLink = escapeHtml(inviteLink);
    const content = `
      <p><b>${safeInviter}</b> invited you to join <b>${safeOrg}</b>.</p>
      <a href="${safeLink}" style="padding:12px 20px;background:#4f46e5;color:white;text-decoration:none;border-radius:6px;display:inline-block;">
        Accept Invitation
      </a>
      <p>This invitation link may expire soon.</p>
    `;

    await sendEmail({
      to,
      subject: `You're invited to join ${orgName}`,
      text: `${inviterName} invited you to join ${orgName}: ${inviteLink}`,
      html: baseTemplate(content),
    });
  },
};
