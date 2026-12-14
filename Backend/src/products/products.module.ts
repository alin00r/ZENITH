import { Module } from '@nestjs/common';
import { CatalogController, ProductsController } from './products.controller';
import { ProductsService } from './products.service';

@Module({ controllers: [CatalogController, ProductsController], providers: [ProductsService] })
export class ProductsModule {}

