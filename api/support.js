const nodemailer = require('nodemailer');

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.end(JSON.stringify(body));
}

module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.statusCode = 204;
    return res.end();
  }
  if (req.method !== 'POST') {
    return json(res, 405, { ok: false, error: 'Method not allowed' });
  }

  let body = '';
  for await (const chunk of req) body += chunk;
  let data;
  try {
    data = JSON.parse(body || '{}');
  } catch {
    return json(res, 400, { ok: false, error: 'Invalid JSON' });
  }

  const name = String(data.name || '').trim();
  const email = String(data.email || '').trim();
  const product = String(data.product || 'PressCraft Publishing Studio').trim();
  const subject = String(data.subject || '').trim();
  const message = String(data.message || '').trim();

  if (!name || !email || !subject || !message) {
    return json(res, 400, { ok: false, error: 'Please fill in all required fields.' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json(res, 400, { ok: false, error: 'Please enter a valid email address.' });
  }

  const host = process.env.SMTP_HOST || 'smtp.hostinger.com';
  const port = Number(process.env.SMTP_PORT || 465);
  const user = process.env.SMTP_USER || 'support@7layer.studio';
  const pass = process.env.SMTP_PASS;
  if (!pass) {
    return json(res, 500, { ok: false, error: 'Email is not configured.' });
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });

  const supportTo = process.env.SUPPORT_TO || 'support@7layer.studio';

  try {
    // Email to support
    await transporter.sendMail({
      from: `"PressCraft Support" <${user}>`,
      to: supportTo,
      replyTo: email,
      subject: `[Support] ${product} — ${subject}`,
      text: `New support request\n\nName: ${name}\nEmail: ${email}\nProduct: ${product}\nSubject: ${subject}\n\nMessage:\n${message}`,
      html: `
        <h2>New Support Request</h2>
        <p><strong>Name:</strong> ${escapeHtml(name)}</p>
        <p><strong>Email:</strong> ${escapeHtml(email)}</p>
        <p><strong>Product:</strong> ${escapeHtml(product)}</p>
        <p><strong>Subject:</strong> ${escapeHtml(subject)}</p>
        <hr />
        <p style="white-space:pre-wrap;">${escapeHtml(message)}</p>
      `,
    });

    // Confirmation to the person who submitted
    await transporter.sendMail({
      from: `"PressCraft Support" <${user}>`,
      to: email,
      subject: `We received your support request — ${product}`,
      text: `Hi ${name},\n\nThanks for contacting us about ${product}.\n\nWe received your message and will reply within 24 hours (usually sooner on business days).\n\nSubject: ${subject}\n\nIf you need to add anything, just reply to this email.\n\n— PressCraft Support\nsupport@7layer.studio`,
      html: `
        <p>Hi ${escapeHtml(name)},</p>
        <p>Thanks for contacting us about <strong>${escapeHtml(product)}</strong>.</p>
        <p>We received your message and will reply within <strong>24 hours</strong> (usually sooner on business days).</p>
        <p><strong>Subject:</strong> ${escapeHtml(subject)}</p>
        <p>If you need to add anything, just reply to this email.</p>
        <p>— PressCraft Support<br />support@7layer.studio</p>
      `,
    });

    return json(res, 200, { ok: true });
  } catch (err) {
    console.error('Support email error:', err);
    return json(res, 500, { ok: false, error: 'Could not send email. Please try again or email support@7layer.studio directly.' });
  }
};

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&')
    .replace(/</g, '<')
    .replace(/>/g, '>')
    .replace(/"/g, '"');
}
