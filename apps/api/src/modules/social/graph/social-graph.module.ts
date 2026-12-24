import { Module } from '@nestjs/common';
import { ContactHasher } from './contact-hash.js';
import { SocialGraphService } from './social-graph.service.js';

/** Low-level graph module with no dependencies on profiles, so profiles and social can both use it. */
@Module({
  providers: [SocialGraphService, ContactHasher],
  exports: [SocialGraphService, ContactHasher],
})
export class SocialGraphModule {}
