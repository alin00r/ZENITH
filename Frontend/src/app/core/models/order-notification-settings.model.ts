export interface OrderNotificationSettings {
  recipients: string[];
  enabled: boolean;
  /** Gmail account the server sends from; null when email is not configured. */
  sender: string | null;
  configured: boolean;
}
