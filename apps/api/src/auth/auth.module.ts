import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AuthAccountService } from './auth.account.service';

@Global()
@Module({
  imports: [JwtModule.register({ secret: process.env.JWT_SECRET ?? 'dev-only-secret' })],
  controllers: [AuthController],
  providers: [AuthService, AuthAccountService],
  exports: [AuthService, JwtModule],
})
export class AuthModule {}
