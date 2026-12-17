import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AdminRequest, PUBLIC_CACHE, Public } from '../auth/security';
import { CatalogDto, EditProductDto, EditVariantDto, ImageDto, NoteDto, ProductDto, StockDto, VariantDto } from './products.dto';
import { ProductsService } from './products.service';

@ApiTags('Catalog') @Public() @Controller('products')
export class CatalogController {
  constructor(private readonly products: ProductsService) {}
  @Header('Cache-Control', PUBLIC_CACHE) @Get() list(@Query() dto: CatalogDto) { return this.products.list(dto); }
  @Header('Cache-Control', PUBLIC_CACHE) @Get('featured') featured(@Query() dto: CatalogDto) { return this.products.list({ ...dto, featured: true }); }
  @Header('Cache-Control', PUBLIC_CACHE) @Get(':slug') details(@Param('slug') slug: string) { return this.products.details(slug); }
}
@ApiTags('Admin catalog') @ApiBearerAuth() @Controller('admin')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}
  @Get('products') list(@Query() dto: CatalogDto) { return this.products.list(dto, true); }
  @Get('products/:id') details(@Param('id', ParseUUIDPipe) id: string) { return this.products.details(id, true, true); }
  @Post('products') create(@Body() dto: ProductDto) { return this.products.create(dto); }
  @Patch('products/:id') edit(@Param('id', ParseUUIDPipe) id: string, @Body() dto: EditProductDto) { return this.products.edit(id, dto); }
  @Delete('products/:id') archive(@Param('id', ParseUUIDPipe) id: string) { return this.products.edit(id, { active: false }); }
  @Delete('products/:id/permanent') @HttpCode(204) deletePermanently(@Param('id', ParseUUIDPipe) id: string) { return this.products.deletePermanently(id); }
  @Post('products/:id/variants') variant(@Param('id', ParseUUIDPipe) id: string, @Body() dto: VariantDto) { return this.products.createVariant(id, dto); }
  @Patch('variants/:id') editVariant(@Param('id', ParseUUIDPipe) id: string, @Body() dto: EditVariantDto) { return this.products.editVariant(id, dto); }
  @Delete('variants/:id') deactivate(@Param('id', ParseUUIDPipe) id: string) { return this.products.editVariant(id, { active: false }); }
  @Post('variants/:id/stock') stock(@Param('id', ParseUUIDPipe) id: string, @Body() dto: StockDto, @Req() req: AdminRequest) { return this.products.stock(id, dto, req.admin.id); }
  @Get('variants/:id/stock-history') history(@Param('id', ParseUUIDPipe) id: string) { return this.products.history(id); }
  @Post('products/:id/images') image(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ImageDto) { return this.products.image(id, dto); }
  @Patch('products/:id/images/:child') editImage(@Param('id', ParseUUIDPipe) id: string, @Param('child', ParseUUIDPipe) child: string, @Body() dto: ImageDto) { return this.products.image(id, dto, child); }
  @Delete('products/:id/images/:child') @HttpCode(204) removeImage(@Param('id', ParseUUIDPipe) id: string, @Param('child', ParseUUIDPipe) child: string) { return this.products.removeChild(id, child, 'product_images'); }
  @Post('products/:id/notes') note(@Param('id', ParseUUIDPipe) id: string, @Body() dto: NoteDto) { return this.products.note(id, dto); }
  @Patch('products/:id/notes/:child') editNote(@Param('id', ParseUUIDPipe) id: string, @Param('child', ParseUUIDPipe) child: string, @Body() dto: NoteDto) { return this.products.note(id, dto, child); }
  @Delete('products/:id/notes/:child') @HttpCode(204) removeNote(@Param('id', ParseUUIDPipe) id: string, @Param('child', ParseUUIDPipe) child: string) { return this.products.removeChild(id, child, 'scent_notes'); }
}
