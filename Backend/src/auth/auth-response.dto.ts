export class AdminResponseDto {
  id!: string;
  email!: string;
}
export class LoginResponseDto {
  accessToken!: string;
  expiresAt!: Date;
  admin!: AdminResponseDto;
}
