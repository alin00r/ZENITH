import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { UiService } from '@core/services/ui.service';
import { ApiService } from '@core/api/api.service';
import { BrandComponent } from '@shared/components/brand/brand.component';

@Component({
  selector: 'z-admin-login',
  imports: [FormsModule, RouterLink, BrandComponent],
  templateUrl: './login.component.html',
})
export class LoginComponent {
  ui = inject(UiService);
  api = inject(ApiService);
  busy = signal(false);
  error = signal('');
  email = '';
  password = '';
  async login() {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.api.login(this.email, this.password);
      this.password = '';
    } catch (e) {
      this.error.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }
}
