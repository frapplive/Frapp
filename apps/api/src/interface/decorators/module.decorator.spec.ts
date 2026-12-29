import { Reflector } from '@nestjs/core';
import { REQUIRED_MODULE_KEY, RequireModule } from './module.decorator';
import { EventController } from '../controllers/event.controller';
import { AttendanceController } from '../controllers/attendance.controller';
import { TaskController } from '../controllers/task.controller';
import { PointsController } from '../controllers/points.controller';
import { ServiceEntryController } from '../controllers/service-entry.controller';
import { RushController } from '../controllers/rush.controller';
import { PollController } from '../controllers/poll.controller';
import { BackworkController } from '../controllers/backwork.controller';
import { ChapterDocumentController } from '../controllers/chapter-document.controller';
import { ReportController } from '../controllers/report.controller';
import { StudyHoursController } from '../controllers/study-hours.controller';
import { StudySessionController } from '../controllers/study-session.controller';
import { StudyZoneController } from '../controllers/study-zone.controller';
import { ChatController } from '../controllers/chat.controller';
import { MemberController } from '../controllers/member.controller';
import { PledgeClassController } from '../controllers/pledge-class.controller';
import { InviteController } from '../controllers/invite.controller';
import { BillingController } from '../controllers/billing.controller';
import { FinancialInvoiceController } from '../controllers/financial-invoice.controller';
import { AlumniController } from '../controllers/alumni.controller';

describe('RequireModule', () => {
  const reflector = new Reflector();
  const moduleOf = (target: Parameters<Reflector['get']>[1]) =>
    reflector.get<string | undefined>(REQUIRED_MODULE_KEY, target);

  it('attaches the module key as route metadata', () => {
    @RequireModule('events')
    class Probe {}

    expect(moduleOf(Probe)).toBe('events');
  });

  it('leaves an undecorated class with no module metadata', () => {
    class Probe {}

    expect(moduleOf(Probe)).toBeUndefined();
  });

  // #264 acceptance criterion 3. The guard is inherited through ChapterGuard,
  // which every one of these controllers already uses — so the only way to
  // miss one is to forget the decorator. This table is that check.
  describe('paid-module controller coverage', () => {
    it.each([
      ['EventController', EventController, 'events'],
      ['AttendanceController', AttendanceController, 'events'],
      ['TaskController', TaskController, 'tasks'],
      ['PointsController', PointsController, 'points'],
      ['ServiceEntryController', ServiceEntryController, 'hours'],
      ['RushController', RushController, 'rush'],
      ['PollController', PollController, 'polls'],
      ['BackworkController', BackworkController, 'backwork'],
      ['ChapterDocumentController', ChapterDocumentController, 'documents'],
      ['ReportController', ReportController, 'reports'],
      ['StudyHoursController', StudyHoursController, 'hours'],
      ['StudySessionController', StudySessionController, 'hours'],
    ])('%s gates on the %s module', (_name, controller, moduleKey) => {
      expect(moduleOf(controller)).toBe(moduleKey);
    });
  });

  // Gating any of these would break a documented guarantee, so the absence is
  // asserted rather than left to chance.
  describe('deliberately ungated controllers', () => {
    it.each([
      // Free always-on modules — not toggleable, so a gate would be dead code.
      ['ChatController', ChatController],
      ['MemberController', MemberController],
      ['InviteController', InviteController],
      ['PledgeClassController', PledgeClassController],
      // Retired (#8758): an empty list for the builds still in the stores.
      ['StudyZoneController', StudyZoneController],
      // Paying for the plan is how a chat only chapter gets everything back.
      ['BillingController', BillingController],
      // Retired (#8258): an empty list or a 404 for the builds still in the
      // stores, which a module refusal would break.
      ['FinancialInvoiceController', FinancialInvoiceController],
      // members.alumni is a sub-feature of the free `members` module.
      ['AlumniController', AlumniController],
    ])('%s carries no module gate', (_name, controller) => {
      expect(moduleOf(controller)).toBeUndefined();
    });
  });
});
