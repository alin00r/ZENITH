import { BadGatewayException, BadRequestException, Injectable, InternalServerErrorException, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { createTransport } from 'nodemailer';
import type { GuestOrderResponseDto } from '../orders/order-response.dto';
import { NotificationSettingsDto } from './notifications.dto';

export interface NotificationSettings { recipients: string[]; enabled: boolean }
export interface MailMessage { from: string; to: string[]; subject: string; text: string; html: string }
export interface MailTransport { sendMail(message: MailMessage): Promise<unknown> }

const PAYMENT_LABELS: Record<string, string> = {
  CASH_ON_DELIVERY: 'Cash on delivery',
  VODAFONE_CASH: 'Vodafone Cash',
  INSTAPAY: 'InstaPay',
};
// A slow SMTP server must never hold a checkout response open for long.
const SEND_TIMEOUT_MS = 10000;

const egp = (piastres: number) => `EGP ${(piastres / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const escape = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
// Subjects are single-line headers; strip control characters from customer-supplied text.
const oneLine = (value: string) => value.replace(/[\r\n\t\u0000-\u001f\u007f]+/g, ' ').trim();

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private transport?: MailTransport;

  constructor(private readonly db: DataSource, private readonly config: ConfigService) {}

  sender(): string | null {
    return this.config.get<string>('SMTP_USER') || null;
  }

  /** Lazily created so the app starts even when email is not configured. Tests replace it via setTransport. */
  private mailer(): MailTransport | null {
    const user = this.sender();
    const pass = this.config.get<string>('SMTP_PASS')?.replace(/\s+/g, '');
    if (!user || !pass) return null;
    this.transport ??= createTransport({
      host: 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass },
      connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: SEND_TIMEOUT_MS,
    }) as unknown as MailTransport;
    return this.transport;
  }

  setTransport(transport: MailTransport): void {
    this.transport = transport;
  }

  async get(): Promise<NotificationSettings & { sender: string | null; configured: boolean }> {
    const rows = await this.db.query('SELECT recipients, enabled FROM order_notification_settings WHERE id = $1', ['main']) as NotificationSettings[];
    if (!rows[0]) throw new InternalServerErrorException('Order email settings are not configured');
    return { ...rows[0], sender: this.sender(), configured: this.mailer() !== null };
  }

  async save(dto: NotificationSettingsDto) {
    const recipients = [...new Set(dto.recipients.map(r => r.trim().toLowerCase()))];
    await this.db.query(
      `INSERT INTO order_notification_settings(id, recipients, enabled) VALUES($1, $2, $3)
       ON CONFLICT(id) DO UPDATE SET recipients = EXCLUDED.recipients, enabled = EXCLUDED.enabled`,
      ['main', recipients, dto.enabled],
    );
    return this.get();
  }

  async sendTest(): Promise<{ sent_to: string[] }> {
    const mailer = this.mailer();
    if (!mailer) throw new ServiceUnavailableException('Email sending is not configured on the server (SMTP_USER / SMTP_PASS)');
    const { recipients } = await this.get();
    if (!recipients.length) throw new BadRequestException('Add at least one recipient email first');
    try {
      await this.send(mailer, {
        to: recipients,
        subject: 'ZENITH test email · order notifications work',
        text: 'This is a test from the ZENITH dashboard. New orders will be emailed to this address.',
        html: '<p>This is a test from the ZENITH dashboard.</p><p>New orders will be emailed to this address.</p>',
      });
    } catch {
      throw new BadGatewayException('The email server rejected the message. Check the Gmail address and app password.');
    }
    return { sent_to: recipients };
  }

  /** Best effort: never throws, so a mail problem can never fail or roll back a checkout. */
  async notifyNewOrder(order: GuestOrderResponseDto): Promise<void> {
    try {
      const mailer = this.mailer();
      if (!mailer) return;
      const { recipients, enabled } = await this.get();
      if (!enabled || !recipients.length) return;
      await this.send(mailer, { to: recipients, ...this.orderEmail(order) });
    } catch (error) {
      // Log only the reference and error class; order emails contain customer personal data.
      this.logger.warn(`Order email for ${order.reference} failed: ${(error as Error)?.name ?? 'Error'}`);
    }
  }

  private async send(mailer: MailTransport, message: Omit<MailMessage, 'from'>) {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Email send timed out')), SEND_TIMEOUT_MS); });
    try {
      await Promise.race([mailer.sendMail({ from: `ZENITH Orders <${this.sender()}>`, ...message }), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  orderEmail(order: GuestOrderResponseDto): { subject: string; text: string; html: string } {
    const admin = `${this.config.get<string>('FRONTEND_ORIGIN') ?? ''}/admin`;
    const payment = PAYMENT_LABELS[order.payment_method] ?? order.payment_method;
    const place = [order.city, order.governorate_name_ar].filter(Boolean).join('، ');
    const items = order.items.map(i => ({
      name: `${i.name_ar} / ${i.name_en} · ${i.volume_ml} ml ${i.format.toLowerCase()}`,
      quantity: i.quantity, total: egp(i.line_total),
    }));
    const subject = oneLine(`New order ${order.reference} · ${egp(order.total)} · ${order.customer_name}`);
    const text = [
      `New order ${order.reference}`, '',
      `Customer: ${order.customer_name}`, `Phone: ${order.phone}`, `Address: ${order.address}`, `Area: ${place}`,
      ...(order.notes ? [`Notes: ${order.notes}`] : []), `Payment: ${payment}`, '',
      ...items.map(i => `${i.quantity} × ${i.name} = ${i.total}`), '',
      `Subtotal: ${egp(order.subtotal)}`, `Shipping: ${egp(order.shipping_fee)}`, `Total: ${egp(order.total)}`, '',
      `Open the dashboard: ${admin}`,
    ].join('\n');
    const row = (label: string, value: string) =>
      `<tr><td style="padding:4px 12px 4px 0;color:#777">${label}</td><td style="padding:4px 0"><b>${escape(value)}</b></td></tr>`;
    const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#1d1d1f;max-width:600px">
<h2 style="margin:0 0 4px">New order ${escape(order.reference)}</h2>
<p style="margin:0 0 16px;color:#777">${escape(egp(order.total))} · ${escape(payment)}</p>
<table style="border-collapse:collapse;margin-bottom:16px">
${row('Customer', order.customer_name)}${row('Phone', order.phone)}${row('Address', order.address)}${row('Area', place)}${order.notes ? row('Notes', order.notes) : ''}${row('Payment', payment)}
</table>
<table style="border-collapse:collapse;width:100%;margin-bottom:16px">
<tr><th align="left" style="border-bottom:1px solid #ddd;padding:6px 0">Item</th><th style="border-bottom:1px solid #ddd;padding:6px">Qty</th><th align="right" style="border-bottom:1px solid #ddd;padding:6px 0">Total</th></tr>
${items.map(i => `<tr><td style="padding:6px 0">${escape(i.name)}</td><td align="center">${i.quantity}</td><td align="right">${escape(i.total)}</td></tr>`).join('\n')}
</table>
<table style="border-collapse:collapse;margin-left:auto">
${row('Subtotal', egp(order.subtotal))}${row('Shipping', egp(order.shipping_fee))}${row('Total', egp(order.total))}
</table>
<p style="margin-top:24px"><a href="${escape(admin)}" style="background:#b8964f;color:#fff;padding:10px 18px;text-decoration:none;border-radius:4px">Open dashboard</a></p>
</div>`;
    return { subject, text, html };
  }
}
