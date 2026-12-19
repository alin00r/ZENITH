import Joi from 'joi';

export const databaseEnvironmentSchema = Joi.object({
  DB_HOST: Joi.string().trim().required(),
  DB_PORT: Joi.number().port().default(5432),
  DB_USERNAME: Joi.string().trim().required(),
  DB_PASSWORD: Joi.string().required(),
  DB_DATABASE: Joi.string().trim().required(),
  DB_SSL: Joi.boolean().default(false),
});

export const environmentSchema = databaseEnvironmentSchema.keys({
  NODE_ENV: Joi.string().valid('development', 'test', 'production').default('development'),
  PORT: Joi.number().port().default(3000),
  FRONTEND_ORIGINS: Joi.string().custom((value: string, helpers) => {
    try {
      if (value.split(',').every(origin => { const url = new URL(origin.trim()); return ['http:', 'https:'].includes(url.protocol) && url.origin === origin.trim(); })) return value;
    } catch { /* Reject malformed allowlists. */ }
    return helpers.error('any.invalid');
  }).optional(),
  SESSION_HOURS: Joi.number().integer().min(1).max(168).default(12),
  GUEST_TOKEN_SECRET: Joi.string().pattern(/^[a-f0-9]{64,}$/).required(),
  TRANSFER_DEADLINE_HOURS: Joi.number().integer().min(1).max(168).default(24),
  COD_DEADLINE_HOURS: Joi.number().integer().min(1).max(168).default(24),
  RESUBMISSION_HOURS: Joi.number().integer().min(1).max(168).default(24),
  ENABLED_PAYMENT_METHODS: Joi.string().pattern(/^(CASH_ON_DELIVERY|VODAFONE_CASH|INSTAPAY)(,(CASH_ON_DELIVERY|VODAFONE_CASH|INSTAPAY))*$/).default('CASH_ON_DELIVERY'),
  VODAFONE_RECIPIENT: Joi.string().pattern(/^01[0125][0-9]{8}$/).optional(),
  VODAFONE_NAME: Joi.string().max(150).optional(),
  INSTAPAY_RECIPIENT: Joi.string().max(150).optional(),
  INSTAPAY_NAME: Joi.string().max(150).optional(),
  STORAGE_PATH: Joi.string().required(),
  MEDIA_STORAGE: Joi.string().valid('local','imagekit').default('local'),
  IMAGEKIT_PUBLIC_KEY: Joi.string().trim().empty('').pattern(/^public_/).optional(),
  IMAGEKIT_PRIVATE_KEY: Joi.string().trim().empty('').pattern(/^private_/).when('MEDIA_STORAGE',{ is: 'imagekit',then: Joi.required(),otherwise: Joi.optional() }),
  IMAGEKIT_URL_ENDPOINT: Joi.string().trim().empty('').pattern(/^https:\/\/ik\.imagekit\.io\/[A-Za-z0-9_-]+\/?$/).when('MEDIA_STORAGE',{ is: 'imagekit',then: Joi.required(),otherwise: Joi.optional() }),
  // Gmail account and app password used to email new orders; both unset disables order emails.
  SMTP_USER: Joi.string().trim().empty('').email({ tlds: { allow: false } }).optional(),
  SMTP_PASS: Joi.string().empty('').when('SMTP_USER', { is: Joi.exist(), then: Joi.required(), otherwise: Joi.optional() }),
  UPLOAD_MAX_BYTES: Joi.number().integer().min(1024).max(20000000).default(5000000),
  UPLOAD_MAX_DIMENSION: Joi.number().integer().min(100).max(10000).default(6000),
  UPLOAD_MAX_PIXELS: Joi.number().integer().min(10000).max(40000000).default(20000000),
  RECEIPT_LIMIT: Joi.number().integer().min(1).max(20).default(5),
  ORPHAN_RETENTION_HOURS: Joi.number().integer().min(24).default(48),
  TRUST_PROXY_HOPS: Joi.number().integer().min(0).max(5).default(0),
  FRONTEND_ORIGIN: Joi.string().custom((value: string, helpers) => {
    try {
      const url = new URL(value);
      if (['http:', 'https:'].includes(url.protocol) && url.origin === value) {
        return value;
      }
    } catch {
      // Return the same validation error for malformed URLs and non-origins.
    }
    return helpers.error('any.invalid');
  }).required(),
});

export function validateEnvironment(input: Record<string, unknown>): Record<string, unknown> {
  const result = environmentSchema.validate(input, { allowUnknown: true, abortEarly: false });
  if (result.error) {
    // Joi's default pattern errors include the rejected value, which may be a secret.
    throw new Error(`Invalid environment keys: ${result.error.details.map(detail => detail.path.join('.')).join(', ')}`);
  }
  return result.value as Record<string, unknown>;
}
