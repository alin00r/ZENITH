import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { UiService } from '@core/services/ui.service';

@Component({
  selector: 'zenith-root',
  imports: [RouterOutlet],
  templateUrl: './app.component.html',
})
export class AppComponent {
  ui = inject(UiService);
}
