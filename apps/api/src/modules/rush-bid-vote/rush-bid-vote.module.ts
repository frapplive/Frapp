import { Module } from '@nestjs/common';
import { RushBidVoteService } from '../../application/services/rush-bid-vote.service';
import { RushBidVoteSweepService } from '../../application/workers/rush-bid-vote-sweep.service';
import { RushBidVoteController } from '../../interface/controllers/rush-bid-vote.controller';
import { AuthModule } from '../auth/auth.module';
import { ChapterModule } from '../chapter/chapter.module';
import { NotificationModule } from '../notification/notification.module';
import { RbacModule } from '../rbac/rbac.module';
import { RushMarkModule } from '../rush-mark/rush-mark.module';

/**
 * The chapter's vote on bids (#7674), apart from `RushModule` because
 * `ActivityModule` reads it too, for Needs you, and needs nothing else of
 * recruitment.
 */
@Module({
  // RushMarkModule → the vote and pipeline repositories; ChapterModule →
  // MEMBER_REPOSITORY; AuthModule → USER_REPOSITORY, for members' names.
  imports: [
    AuthModule,
    ChapterModule,
    NotificationModule,
    RbacModule,
    RushMarkModule,
  ],
  controllers: [RushBidVoteController],
  providers: [RushBidVoteService, RushBidVoteSweepService],
  exports: [RushBidVoteService],
})
export class RushBidVoteModule {}
