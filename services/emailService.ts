import nodemailer from 'nodemailer';

export interface EmailReplyOptions {
  to: string;
  recipientName: string;
  originalSubject: string;
  originalMessage: string;
  replyContent: string;
  senderName?: string;
  senderEmail?: string;
}

export interface SendEmailResult {
  success: boolean;
  messageId?: string;
  error?: string;
  configured: boolean;
}

/**
 * Creates and returns the active Nodemailer transporter configured from environment variables.
 */
export function getMailTransporter() {
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT) || 465;
  const user = process.env.SMTP_USER || process.env.EMAIL_USER || '';
  const pass = process.env.SMTP_PASS || process.env.EMAIL_PASS || process.env.SMTP_PASSWORD || '';
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;

  if (!user || !pass) {
    return null;
  }

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: {
      user,
      pass,
    },
    tls: {
      rejectUnauthorized: false, // Prevents self-signed or proxy certificate failures
    },
  });
}

/**
 * Checks whether SMTP credentials are fully provided in environment variables.
 */
export function isEmailConfigured(): boolean {
  if (process.env.BREVO_API_KEY) return true;
  const user = process.env.SMTP_USER || process.env.EMAIL_USER || '';
  const pass = process.env.SMTP_PASS || process.env.EMAIL_PASS || process.env.SMTP_PASSWORD || '';
  return Boolean(user && pass);
}

function buildUnsubscribeHeaders(recipientEmail: string): Record<string, string> {
  const baseUrl = (process.env.APP_URL || 'https://ssportfoliomine-1.onrender.com').replace(/\/$/, '');
  const adminEmail = process.env.ADMIN_ALERT_EMAIL || 'sirroshan999@gmail.com';
  const unsubUrl = `${baseUrl}/api/unsubscribe?email=${encodeURIComponent(recipientEmail)}`;
  return {
    'List-Unsubscribe': `<${unsubUrl}>, <mailto:${adminEmail}?subject=unsubscribe>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  };
}

async function sendViaBrevoApi(params: {
  toEmail: string;
  toName?: string;
  senderName: string;
  senderEmail: string;
  replyToEmail?: string;
  subject: string;
  htmlContent: string;
}): Promise<SendEmailResult | null> {
  const apiKey = process.env.BREVO_API_KEY;
  if (!apiKey) return null;

  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': apiKey,
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { name: params.senderName, email: params.senderEmail },
        to: [{ email: params.toEmail, name: params.toName || params.toEmail }],
        ...(params.replyToEmail ? { replyTo: { email: params.replyToEmail } } : {}),
        subject: params.subject,
        htmlContent: params.htmlContent,
        headers: buildUnsubscribeHeaders(params.toEmail),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      return { success: true, configured: true, messageId: data?.messageId };
    }
    return {
      success: false,
      configured: true,
      error: data?.message || `Brevo API error (${res.status})`,
    };
  } catch (err: any) {
    return {
      success: false,
      configured: true,
      error: err?.message || 'Brevo API request failed',
    };
  }
}

/**
 * Sends a real email response to a visitor who reached out via the portfolio contact form.
 */
export async function sendContactReplyEmail(options: EmailReplyOptions): Promise<SendEmailResult> {
  const {
    to,
    recipientName,
    originalSubject,
    originalMessage,
    replyContent,
    senderName = 'Sagar Singh',
    senderEmail = process.env.SMTP_USER || 'sirroshan999@gmail.com',
  } = options;

  const subject = originalSubject.startsWith('Re:') ? originalSubject : `Re: ${originalSubject}`;
  const from = `"${senderName}" <${senderEmail}>`;

  // HTML Email Template with Sagar Singh Dark/Ruby Luxury Portfolio Aesthetic
  const htmlContent = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${subject}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #080a10; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #f4f4f5;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color: #080a10; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" max-width="600" style="max-width: 600px; background-color: #0d101a; border: 1px solid #27272a; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 40px rgba(0,0,0,0.6);">
          <!-- Header Banner -->
          <tr>
            <td style="background: linear-gradient(135deg, #e11d48 0%, #881337 100%); padding: 24px 32px; border-bottom: 1px solid rgba(255,255,255,0.1);">
              <table width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td>
                    <h1 style="margin: 0; font-size: 20px; font-weight: 800; color: #ffffff; letter-spacing: -0.5px;">Sagar Singh</h1>
                    <p style="margin: 4px 0 0; font-size: 12px; color: rgba(255,255,255,0.85); font-family: monospace;">Web & AI Developer · Data Analytics</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Reply Content -->
          <tr>
            <td style="padding: 32px;">
              <p style="margin: 0 0 16px; font-size: 15px; color: #e4e4e7; line-height: 1.6;">
                Hi <strong>${recipientName || 'there'}</strong>,
              </p>

              <div style="font-size: 14px; color: #f4f4f5; line-height: 1.7; white-space: pre-wrap; margin-bottom: 24px; padding: 16px; background-color: #121624; border-left: 3px solid #e11d48; border-radius: 8px;">
${replyContent.trim()}
              </div>

              <!-- Quoted Previous Message Thread -->
              <div style="margin-top: 32px; padding-top: 24px; border-top: 1px dashed #27272a;">
                <p style="margin: 0 0 8px; font-size: 11px; font-family: monospace; text-transform: uppercase; letter-spacing: 0.5px; color: #71717a;">
                  In response to your inquiry:
                </p>
                <div style="padding: 14px 18px; background-color: #090b12; border: 1px solid #1f2430; border-radius: 8px; font-size: 12px; color: #a1a1aa; line-height: 1.6; font-style: italic;">
                  <strong style="color: #d4d4d8; font-style: normal;">Subject:</strong> ${originalSubject}<br>
                  ${originalMessage}
                </div>
              </div>

              <!-- Sign-off -->
              <div style="margin-top: 32px; padding-top: 20px; border-top: 1px solid #1e2230;">
                <p style="margin: 0; font-size: 13px; color: #d4d4d8; font-weight: 600;">
                  Warm regards,
                </p>
                <p style="margin: 4px 0 0; font-size: 14px; color: #ffffff; font-weight: 700;">
                  ${senderName}
                </p>
                <p style="margin: 2px 0 0; font-size: 11px; color: #71717a; font-family: monospace;">
                  Bengaluru, India · <a href="https://sagarsingh.dev" style="color: #fb7185; text-decoration: none;">Portfolio & Case Studies</a>
                </p>
              </div>
            </td>
          </tr>

          <!-- Footer Bar -->
          <tr>
            <td style="padding: 16px 32px; background-color: #060810; border-top: 1px solid #1a1e2b; text-align: center;">
              <p style="margin: 0; font-size: 11px; color: #52525b;">
                Sent directly from Sagar Singh's Portfolio Admin Command Center.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `.trim();

  const textContent = `
Hi ${recipientName || 'there'},

${replyContent.trim()}

--------------------------------------------------
In response to your message regarding "${originalSubject}":
${originalMessage}
--------------------------------------------------

Warm regards,
${senderName}
Web & AI Developer · Data Analytics
Portfolio: https://sagarsingh.dev
  `.trim();

  const transporter = getMailTransporter();
  if (transporter) {
    try {
      const info = await transporter.sendMail({
        from,
        to,
        subject,
        text: textContent,
        html: htmlContent,
        replyTo: senderEmail,
        headers: buildUnsubscribeHeaders(to),
      });
      return { success: true, configured: true, messageId: info.messageId };
    } catch (err: any) {
      console.warn('Nodemailer sendMail failed, falling back to Brevo API:', err?.message || err);
    }
  }

  const brevoResult = await sendViaBrevoApi({
    toEmail: to,
    toName: recipientName,
    senderName,
    senderEmail: process.env.BREVO_SENDER_EMAIL || senderEmail,
    replyToEmail: process.env.BREVO_SENDER_EMAIL || senderEmail,
    subject,
    htmlContent,
  });
  if (brevoResult) return brevoResult;

  return {
    success: false,
    configured: false,
    error: 'Email credentials missing. Set SMTP_USER & SMTP_PASS or BREVO_API_KEY.',
  };
}

/**
 * Sends an instant notification email to Sagar Singh's personal Gmail inbox
 * whenever a visitor fills out the contact form.
 */
export async function sendNewInquiryNotificationToAdmin(inquiry: {
  name: string;
  email: string;
  subject?: string;
  message: string;
  company?: string;
  clientIp?: string;
}): Promise<SendEmailResult> {
  const adminRecipient = process.env.ADMIN_ALERT_EMAIL || 'sirroshan999@gmail.com';
  const subject = `🔔 New Portfolio Lead: ${inquiry.name} (${inquiry.subject || 'Inquiry'})`;
  const from = `"Sagar Portfolio Lead Bot" <${process.env.SMTP_USER || adminRecipient}>`;

  const htmlContent = `
<!DOCTYPE html>
<html>
<body style="background:#080a10;color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;padding:24px;margin:0;">
  <div style="max-width:580px;margin:0 auto;background:#0d101a;border:1px solid #27272a;border-radius:14px;overflow:hidden;box-shadow:0 10px 40px rgba(0,0,0,0.6);">
    <div style="background:linear-gradient(135deg,#e11d48,#881337);padding:20px 24px;color:#fff;">
      <h2 style="margin:0;font-size:18px;font-weight:800;">New Contact Form Message!</h2>
      <p style="margin:4px 0 0;font-size:12px;opacity:0.9;">A visitor reached out from your portfolio at ssportfoliomines.vercel.app</p>
    </div>
    <div style="padding:24px;font-size:14px;line-height:1.6;color:#e4e4e7;">
      <p style="margin:0 0 8px;"><strong>From:</strong> ${inquiry.name} &lt;<a href="mailto:${inquiry.email}" style="color:#fb7185;">${inquiry.email}</a>&gt;</p>
      ${inquiry.company ? `<p style="margin:0 0 8px;"><strong>Company:</strong> ${inquiry.company}</p>` : ''}
      <p style="margin:0 0 12px;"><strong>Subject:</strong> ${inquiry.subject || 'Portfolio Inquiry'}</p>
      <div style="margin:16px 0;padding:16px;background:#141724;border-left:3px solid #e11d48;border-radius:8px;font-size:13px;line-height:1.7;color:#f4f4f5;white-space:pre-wrap;">${inquiry.message}</div>
      <div style="margin-top:24px;text-align:center;">
        <a href="https://mypf2.netlify.app/" style="display:inline-block;padding:11px 22px;background:#e11d48;color:#fff;text-decoration:none;font-weight:bold;border-radius:8px;font-size:13px;box-shadow:0 4px 15px rgba(225,29,72,0.4);">
          Open in Admin Command Center →
        </a>
      </div>
    </div>
  </div>
</body>
</html>
  `.trim();

  const sendWithFailover = async (mail: {
    toEmail: string;
    toName?: string;
    replyToEmail: string;
    mailSubject: string;
    mailHtml: string;
  }): Promise<SendEmailResult> => {
    const transporter = getMailTransporter();
    if (transporter) {
      try {
        const info = await transporter.sendMail({
          from,
          to: mail.toEmail,
          subject: mail.mailSubject,
          html: mail.mailHtml,
          replyTo: mail.replyToEmail,
          headers: buildUnsubscribeHeaders(mail.toEmail),
        });
        return { success: true, configured: true, messageId: info.messageId };
      } catch (err: any) {
        console.warn('Nodemailer failed, falling back to Brevo API:', err?.message || err);
      }
    }

    const brevoResult = await sendViaBrevoApi({
      toEmail: mail.toEmail,
      toName: mail.toName,
      senderName: 'Sagar Singh Portfolio',
      senderEmail: process.env.BREVO_SENDER_EMAIL || adminRecipient,
      replyToEmail: mail.replyToEmail,
      subject: mail.mailSubject,
      htmlContent: mail.mailHtml,
    });
    if (brevoResult) return brevoResult;

    return {
      success: false,
      configured: false,
      error: 'Email not configured (SMTP_USER & SMTP_PASS or BREVO_API_KEY needed).',
    };
  };

  // 1. Send lead notification to Sagar's Gmail (sirroshan999@gmail.com)
  const adminResult = await sendWithFailover({
    toEmail: adminRecipient,
    toName: 'Sagar Singh',
    replyToEmail: inquiry.email,
    mailSubject: subject,
    mailHtml: htmlContent,
  });

  // 2. Send confirmation copy to the visitor's entered email
  if (inquiry.email && inquiry.email.includes('@')) {
    const visitorHtml = `
<!DOCTYPE html>
<html>
<body style="background:#080a10;color:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;padding:24px;margin:0;">
  <div style="max-width:560px;margin:0 auto;background:#0d101a;border:1px solid #27272a;border-radius:14px;padding:24px;">
    <h2 style="margin:0 0 8px;color:#fff;font-size:18px;">Thanks for reaching out, ${inquiry.name}!</h2>
    <p style="margin:0 0 14px;color:#d4d4d8;font-size:14px;line-height:1.6;">
      I have received your message regarding <strong>${inquiry.subject || 'Portfolio Inquiry'}</strong> and will get back to you soon.
    </p>
    <div style="padding:14px;background:#141724;border-left:3px solid #e11d48;border-radius:8px;font-size:13px;color:#e4e4e7;white-space:pre-wrap;">${inquiry.message}</div>
    <p style="margin:16px 0 0;font-size:12px;color:#a1a1aa;">— Sagar Singh (sirroshan999@gmail.com)</p>
  </div>
</body>
</html>`.trim();

    void sendWithFailover({
      toEmail: inquiry.email,
      toName: inquiry.name,
      replyToEmail: adminRecipient,
      mailSubject: `We received your message: ${inquiry.subject || 'Portfolio Inquiry'}`,
      mailHtml: visitorHtml,
    });
  }

  return adminResult;
}

