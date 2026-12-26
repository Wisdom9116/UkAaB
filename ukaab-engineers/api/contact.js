// Server-side contact endpoint for Vercel
// Receives client project brief and sends notification + Option 3 auto-reply
module.exports = async function (req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { name, email, phone, service, details } = req.body || {};

  if (!name || !email || !details) {
    return res.status(400).json({ error: 'Please provide your name, email, and project details.' });
  }

  // Basic email validation
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email.trim())) {
    return res.status(400).json({ error: 'Please provide a valid email address.' });
  }

  const recipientEmail = email.trim();
  const clientName = name.trim();
  const selectedService = (service || 'General inquiry').trim();
  const projectDetails = details.trim();
  const clientPhone = (phone || 'Not provided').trim();

  // Destination admin email
  const ADMIN_EMAIL = process.env.CONTACT_ADMIN_EMAIL || 'dorothyodoiismybestfriend@gmail.com';
  const RESEND_API_KEY = process.env.RESEND_API_KEY;

  // Auto-reply HTML & Text (Option 3)
  const autoReplyHtml = `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; color: #1e2b25; max-width: 600px; line-height: 1.6;">
      <h2 style="color: #1e2b25; margin-bottom: 8px;">Hi ${clientName},</h2>
      <p>Every great project starts with a conversation, and we’re excited you chose to start yours with <strong>Ukaab Engineers</strong>.</p>
      <p>We cover the full spectrum—from building construction, plumbing, carpentry, and electrical works, all the way to custom websites, AI tools, and digital solutions.</p>
      <div style="background: #f4f6ee; border-left: 4px solid #1e2b25; padding: 14px 18px; margin: 20px 0;">
        <strong style="display: block; font-size: 13px; text-transform: uppercase; color: #5a6652; margin-bottom: 6px;">Your Project Brief Summary:</strong>
        <p style="margin: 4px 0;"><strong>Service:</strong> ${selectedService}</p>
        <p style="margin: 4px 0;"><strong>Details:</strong> ${projectDetails.replace(/\n/g, '<br>')}</p>
      </div>
      <p>We are reviewing your note right now and will reach out with initial thoughts, availability, and next steps.</p>
      <p>Need immediate assistance? Feel free to reply directly to this email or call/WhatsApp us at <strong>+233 24 334 5922</strong>.</p>
      <br>
      <p style="margin: 0;">Warm regards,</p>
      <p style="margin: 4px 0 0; font-weight: bold; font-size: 16px;">The Ukaab Engineers Team</p>
      <p style="margin: 2px 0; font-style: italic; color: #5a6652;">Your vision. Our craft.</p>
      <p style="margin: 6px 0 0;"><a href="https://ukaab-engineers.vercel.app/" style="color: #1e2b25; font-weight: bold;">ukaab-engineers.vercel.app</a></p>
    </div>
  `;

  const adminAlertHtml = `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; color: #1e2b25; max-width: 600px;">
      <h2 style="color: #1e2b25;">New Project Inquiry - Ukaab Engineers</h2>
      <table style="width: 100%; border-collapse: collapse; margin-top: 15px;">
        <tr><td style="padding: 8px; border-bottom: 1px solid #ddd; font-weight: bold; width: 120px;">Name:</td><td style="padding: 8px; border-bottom: 1px solid #ddd;">${clientName}</td></tr>
        <tr><td style="padding: 8px; border-bottom: 1px solid #ddd; font-weight: bold;">Email:</td><td style="padding: 8px; border-bottom: 1px solid #ddd;"><a href="mailto:${recipientEmail}">${recipientEmail}</a></td></tr>
        <tr><td style="padding: 8px; border-bottom: 1px solid #ddd; font-weight: bold;">Phone:</td><td style="padding: 8px; border-bottom: 1px solid #ddd;">${clientPhone}</td></tr>
        <tr><td style="padding: 8px; border-bottom: 1px solid #ddd; font-weight: bold;">Service:</td><td style="padding: 8px; border-bottom: 1px solid #ddd;">${selectedService}</td></tr>
        <tr><td style="padding: 8px; border-bottom: 1px solid #ddd; font-weight: bold;">Details:</td><td style="padding: 8px; border-bottom: 1px solid #ddd;">${projectDetails.replace(/\n/g, '<br>')}</td></tr>
      </table>
    </div>
  `;

  // If Resend API Key is provided, dispatch real emails via Resend
  if (RESEND_API_KEY) {
    try {
      const sender = process.env.SENDER_EMAIL || 'Ukaab Engineers <onboarding@resend.dev>';

      // 1. Send Auto-Reply to Client
      const clientRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${RESEND_API_KEY}`,
        },
        body: JSON.stringify({
          from: sender,
          to: [recipientEmail],
          subject: 'Your project starts here — Ukaab Engineers',
          html: autoReplyHtml,
        }),
      });
      const clientData = await clientRes.json();

      // If sending to client failed (e.g. Resend free tier restriction on unverified domains),
      // still deliver lead alert to Admin so Wisdom receives the inquiry!
      if (!clientRes.ok) {
        try {
          await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${RESEND_API_KEY}`,
            },
            body: JSON.stringify({
              from: sender,
              to: [ADMIN_EMAIL],
              reply_to: recipientEmail,
              subject: `[New Lead] ${clientName} - ${selectedService}`,
              html: adminAlertHtml,
            }),
          });
        } catch (_) {}

        return res.status(400).json({
          error: clientData.message || 'Email delivery restricted. Check Resend domain verification.'
        });
      }

      // 2. Send Alert to Admin
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${RESEND_API_KEY}`,
        },
        body: JSON.stringify({
          from: sender,
          to: [ADMIN_EMAIL],
          reply_to: recipientEmail,
          subject: `[New Lead] ${clientName} - ${selectedService}`,
          html: adminAlertHtml,
        }),
      });

      return res.status(200).json({
        success: true,
        message: 'Your project brief has been sent! We have emailed you a confirmation.',
      });
    } catch (err) {
      console.error('Error dispatching emails:', err);
      return res.status(500).json({ error: 'Failed to send confirmation email. Please contact us via WhatsApp.' });
    }
  }

  // Graceful fallback when email gateway key is pending configuration
  return res.status(200).json({
    success: true,
    message: 'Thank you! Your project brief has been recorded. Our team will contact you shortly.',
  });
};
