import { DriveFollowingService } from './drive-following.service';

const access = { find: jest.fn(), findGoogleAccounts: jest.fn() };
const members = { findByUserAndChapter: jest.fn() };
const roleEmails = { findByChapter: jest.fn() };

const service = new DriveFollowingService(
  access as never,
  members as never,
  roleEmails as never,
);

describe('DriveFollowingService', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    access.find.mockResolvedValue({ state: 'on' });
    access.findGoogleAccounts.mockResolvedValue([
      { user_id: 'u-google', email: 'one@example.com' },
    ]);
    members.findByUserAndChapter.mockResolvedValue({ role_ids: ['r-member'] });
    roleEmails.findByChapter.mockResolvedValue([
      { role_id: 'r-president', email: 'president@example.com' },
    ]);
  });

  it.each([
    ['off', null],
    ['only being looked at', { state: 'review' }],
  ])('asks nobody for Google while access is %s', async (_name, row) => {
    access.find.mockResolvedValue(row);
    expect(await service.forMember('ch-1', 'u-apple')).toEqual({
      drive_follows: false,
      link_google: false,
    });
    expect(access.findGoogleAccounts).not.toHaveBeenCalled();
  });

  it('asks a member Frapp knows no Google account of', async () => {
    expect(await service.forMember('ch-1', 'u-apple')).toEqual({
      drive_follows: true,
      link_google: true,
    });
  });

  it('asks nothing of a member who has one', async () => {
    expect(await service.forMember('ch-1', 'u-google')).toEqual({
      drive_follows: true,
      link_google: false,
    });
  });

  it("asks nothing of an officer whose role's email opens the folders", async () => {
    members.findByUserAndChapter.mockResolvedValue({
      role_ids: ['r-member', 'r-president'],
    });
    expect(await service.forMember('ch-1', 'u-apple')).toEqual({
      drive_follows: true,
      link_google: false,
    });
  });
});
