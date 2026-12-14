import 'reflect-metadata';
import 'dotenv/config';
import { DataSource } from 'typeorm';
import { databaseEnvironmentSchema } from '../config/environment';
import { DatabaseEnvironment, databaseOptions } from './database-options';

const result = databaseEnvironmentSchema.validate(process.env, {
  allowUnknown: true,
  abortEarly: false,
});
if (result.error) {
  throw new Error(`Invalid database environment keys: ${result.error.details.map(detail => detail.path.join('.')).join(', ')}`);
}

export default new DataSource(databaseOptions(result.value as DatabaseEnvironment));
