import { ApiFailure } from '@core/api/api-failure';
import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { firstValueFrom, timeout } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);
  token = signal('');
  admin = signal<{
    id: string;
    email: string;
  } | null>(null);
  async call<T>(
    path: string,
    options: {
      method?: string;
      body?: unknown;
      admin?: boolean;
      guest?: string;
      headers?: Record<string, string>;
      binary?: boolean;
    } = {},
  ): Promise<T> {
    let headers = new HttpHeaders(options.headers || {});
    if (options.admin) {
      if (!this.token()) throw new ApiFailure(401, 'Authentication required');
      headers = headers.set('Authorization', `Bearer ${this.token()}`);
    }
    if (options.guest) headers = headers.set('X-Guest-Token', options.guest);
    try {
      if (options.binary)
        return (await firstValueFrom(
          this.http
            .request(options.method || 'GET', `/api${path}`, {
              headers,
              body: options.body,
              responseType: 'blob',
            })
            .pipe(timeout(20000)),
        )) as T;
      return await firstValueFrom(
        this.http
          .request<T>(options.method || 'GET', `/api${path}`, { headers, body: options.body })
          .pipe(timeout(options.body instanceof FormData ? 120000 : 20000)),
      );
    } catch (e) {
      const error = e as HttpErrorResponse;
      if (options.admin && error.status === 401) this.clearSession();
      const body = error.error as
        | {
            message?: string | string[];
            requestId?: string;
          }
        | undefined;
      throw new ApiFailure(
        error.status || 0,
        Array.isArray(body?.message)
          ? body.message.join(' · ')
          : body?.message ||
              'تعذر الاتصال بالخادم. تحقق من تشغيل الباك إند. / Cannot reach the API.',
        body?.requestId,
      );
    }
  }
  async login(email: string, password: string) {
    const data = await this.call<{
      accessToken: string;
      admin: {
        id: string;
        email: string;
      };
    }>('/auth/login', { method: 'POST', body: { email, password } });
    this.token.set(data.accessToken);
    this.admin.set(data.admin);
  }
  clearSession() {
    this.token.set('');
    this.admin.set(null);
  }
  async logout() {
    try {
      await this.call('/auth/logout', { method: 'POST', admin: true });
    } finally {
      this.clearSession();
    }
  }
  upload<T>(
    path: string,
    file: File | null,
    options: {
      admin?: boolean;
      guest?: string;
    } = {},
  ): Promise<T> {
    if (
      !file ||
      !file.size ||
      file.size > 5000000 ||
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
    )
      return Promise.reject(
        new Error('اختر صورة JPEG/PNG/WebP بحد أقصى 5 MB. / Select an image up to 5 MB.'),
      );
    const body = new FormData();
    body.append('file', file);
    return this.call<T>(path, { ...options, method: 'POST', body });
  }
}
