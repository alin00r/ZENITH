import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({ selector: 'z-brand', imports: [RouterLink], templateUrl: './brand.component.html' })
export class BrandComponent {
  admin = input(false);
}
