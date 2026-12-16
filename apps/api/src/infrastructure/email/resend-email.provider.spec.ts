import { Logger } from '@nestjs/common';
import * as housePicture from './house/house-picture';
import { ResendEmailProvider } from './resend-email.provider';

describe('ResendEmailProvider', () => {
  const params = {
    to: 'member@example.com',
    joinUrl: 'https://app.frapp.live/join?token=abc',
    role: 'Pledge' as string | null,
    validDays: 7,
  };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('sends via the Resend API and reports success on a 2xx response', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response(null, { status: 200 }));

    const provider = new ResendEmailProvider({
      apiKey: 're_test',
      fromAddress: 'Frapp <invites@mail.frapp.live>',
    });

    const result = await provider.sendInviteEmail(params);

    expect(result).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.resend.com/emails',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer re_test',
        }),
      }),
    );
    const body = JSON.parse((fetchMock.mock.calls[0][1] as any).body);
    expect(body.from).toBe('Frapp <invites@mail.frapp.live>');
    expect(body.to).toBe(params.to);
    expect(body.subject).toBe("You're invited to join a chapter on Frapp");
    expect(body.html).toContain('Your chapter');
    expect(body.text).toContain(
      "You've been invited to join on Frapp as Pledge.",
    );
    expect(body.subject).not.toContain('Signet');
    expect(body.text).toContain(`Open the invite: ${params.joinUrl}`);
  });

  it("ends the bid email with Paul's footer and asks for no reply (#6561)", async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response(null, { status: 200 }));
    const provider = new ResendEmailProvider({
      apiKey: 're_test',
      fromAddress: 'Frapp <invites@mail.frapp.live>',
    });

    await provider.sendBidEmail({
      to: 'leo@state.edu',
      bidUrl: 'https://app.frapp.live/bid#token',
      chapterName: 'Northfield',
      firstName: 'Leo',
      className: 'Spring 2027',
      expiresAt: null,
      extenderFirstName: 'Dev',
    });
    const body = JSON.parse((fetchMock.mock.calls[0][1] as any).body);
    expect(body.text).toContain(
      'This bid comes from the brothers of Northfield.',
    );
    expect(body.html).toContain(
      'This bid comes from the brothers of Northfield.',
    );
    expect(body.text).not.toContain('Reply');
    expect(body.reply_to).toBeUndefined();
  });

  describe("the bid email's picture of the house (#6566)", () => {
    const bid = {
      to: 'leo@state.edu',
      bidUrl: 'https://app.frapp.live/bid#token',
      chapterName: 'Northfield',
      firstName: 'Leo',
      className: 'Spring 2027',
      expiresAt: null,
      extenderFirstName: 'Dev',
      house: {
        input: {
          classes: [{ id: 'c1', name: 'Spring 2027' }],
          residents: [
            {
              id: 'm1',
              name: 'O H',
              photo: null,
              classId: 'c1',
              joinedAt: '2026-01-01T00:00:00.000Z',
            },
          ],
          invitedPending: 0,
          viewer: { seatClassId: 'c1' },
          seenAt: null,
        },
        marks: ['N'],
        accent: null,
      },
    };
    const provider = () =>
      new ResendEmailProvider({
        apiKey: 're_test',
        fromAddress: 'Frapp <invites@mail.frapp.live>',
      });

    it('attaches the picture inline and shows it with its words', async () => {
      const fetchMock = jest
        .spyOn(global, 'fetch')
        .mockResolvedValue(new Response(null, { status: 200 }));
      await expect(provider().sendBidEmail(bid)).resolves.toBe(true);
      const body = JSON.parse((fetchMock.mock.calls[0][1] as any).body);
      expect(body.attachments).toHaveLength(1);
      expect(body.attachments[0]).toMatchObject({
        filename: 'house.png',
        content_type: 'image/png',
        content_id: 'house',
      });
      expect(
        Buffer.from(body.attachments[0].content, 'base64')
          .subarray(1, 4)
          .toString(),
      ).toBe('PNG');
      expect(body.html).toContain('src="cid:house"');
      expect(body.text).toContain(
        "Northfield's house: 1 room, and a room waiting for you in the Spring 2027 class.",
      );
    });

    it('sends without the picture when it cannot be drawn', async () => {
      jest
        .spyOn(housePicture, 'drawHousePicture')
        .mockRejectedValue(new Error('no librsvg'));
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      const fetchMock = jest
        .spyOn(global, 'fetch')
        .mockResolvedValue(new Response(null, { status: 200 }));
      await expect(provider().sendBidEmail(bid)).resolves.toBe(true);
      const body = JSON.parse((fetchMock.mock.calls[0][1] as any).body);
      expect(body.attachments).toBeUndefined();
      expect(body.html).not.toContain('cid:');
      expect(String(warn.mock.calls[0]?.[0])).toContain('without its picture');
    });
  });

  it('leads with the chapter, has one button and no raw link in the HTML (#5628)', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response(null, { status: 200 }));
    const provider = new ResendEmailProvider({
      apiKey: 're_test',
      fromAddress: 'Frapp <invites@mail.frapp.live>',
    });

    await provider.sendInviteEmail({
      ...params,
      joinUrl: 'https://app.frapp.live/join?token=abc&x=1',
      chapterName: 'Phi Gamma Delta Tau Nu',
    });

    const body = JSON.parse((fetchMock.mock.calls[0][1] as any).body);
    // The body as every mail app but Outlook on Windows reads it: Outlook's
    // own copy of the button sits in a comment only it reads, with the same
    // link (#6566).
    const outlook = /<!--\[if mso\]>([\s\S]*?)<!\[endif\]-->/.exec(body.html);
    expect(outlook?.[1].split('join?token=abc')).toHaveLength(2);
    const html: string = body.html
      .replace(/<head>[\s\S]*<\/head>/, '')
      .replace(outlook?.[0] ?? '', '');
    expect(html.indexOf('Phi Gamma Delta Tau Nu')).toBeLessThan(
      html.indexOf('invited to join'),
    );
    expect(html.match(/<a /g)).toHaveLength(1);
    // The link appears once, as the button's href, never as text to copy.
    expect(html.split('join?token=abc')).toHaveLength(2);
    expect(html).toContain(
      'href="https://app.frapp.live/join?token=abc&amp;x=1"',
    );
    expect(html).toContain('>Open the invite</a>');
    expect(html).toContain('The invite works once, for 7 days.');
    expect(body.text).toMatch(/^Phi Gamma Delta Tau Nu\n/);
  });

  it.each([
    [3, 'for 3 days'],
    [1, 'for 1 day'],
  ])('writes out %i day(s) as "%s"', async (validDays, words) => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response(null, { status: 200 }));
    const provider = new ResendEmailProvider({
      apiKey: 're_test',
      fromAddress: 'Frapp <invites@mail.frapp.live>',
    });

    await provider.sendInviteEmail({ ...params, validDays });

    const body = JSON.parse((fetchMock.mock.calls[0][1] as any).body);
    expect(body.html).toContain(`The invite works once, ${words}.`);
    expect(body.text).toContain(`The invite works once, ${words}.`);
  });

  it('names no role for an invite that grants only Everyone', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response(null, { status: 200 }));
    const provider = new ResendEmailProvider({
      apiKey: 're_test',
      fromAddress: 'Frapp <invites@mail.frapp.live>',
    });

    await provider.sendInviteEmail({
      ...params,
      role: null,
      inviterName: 'Paul Carlson',
    });

    const body = JSON.parse((fetchMock.mock.calls[0][1] as any).body);
    expect(body.text).toContain('Paul Carlson invited you to join on Frapp.');
    expect(body.text).not.toContain(' as ');
    expect(body.html).not.toContain(' as ');
  });

  it('names the chapter and who sent it when both are known, escaped in the HTML', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response(null, { status: 200 }));
    const provider = new ResendEmailProvider({
      apiKey: 're_test',
      fromAddress: 'Frapp <invites@mail.frapp.live>',
    });

    await provider.sendInviteEmail({
      ...params,
      chapterName: 'Phi Gamma Delta Tau Nu',
      inviterName: 'Paul <Carlson>',
    });

    const body = JSON.parse((fetchMock.mock.calls[0][1] as any).body);
    // The inviter's free-text name stays out of the subject.
    expect(body.subject).toBe(
      "You're invited to join Phi Gamma Delta Tau Nu on Frapp",
    );
    expect(body.html).toContain('Paul &lt;Carlson&gt; invited you');
    expect(body.html).not.toContain('<Carlson>');
    expect(body.text).toContain(
      'Paul <Carlson> invited you to join on Frapp as Pledge.',
    );
  });

  it("clips a name long enough to carry someone else's message", async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response(null, { status: 200 }));
    const provider = new ResendEmailProvider({
      apiKey: 're_test',
      fromAddress: 'Frapp <invites@mail.frapp.live>',
    });
    const long = `Account locked, verify now at evil.example ${'x'.repeat(80)}`;

    await provider.sendInviteEmail({
      ...params,
      chapterName: long,
      inviterName: long,
    });

    const body = JSON.parse((fetchMock.mock.calls[0][1] as any).body);
    expect(body.subject.length).toBeLessThan(100);
    expect(body.subject).toContain('…');
    expect(body.text).not.toContain('x'.repeat(30));
  });

  it('reports failure on a non-2xx response without throwing', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(
        new Response(null, { status: 422, statusText: 'Unprocessable' }),
      );

    const provider = new ResendEmailProvider({
      apiKey: 're_test',
      fromAddress: 'Frapp <invites@mail.frapp.live>',
    });

    const result = await provider.sendInviteEmail(params);

    expect(result).toBe(false);
  });

  it("logs Resend's reason for a refusal, with any address masked", async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          name: 'validation_error',
          message:
            'The mail.frapp.live domain is not allowed for this key. Sent to someone@example.com',
        }),
        { status: 403, statusText: 'Forbidden' },
      ),
    );
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

    const provider = new ResendEmailProvider({
      apiKey: 're_test',
      fromAddress: 'Frapp <invites@mail.frapp.live>',
    });

    await expect(provider.sendInviteEmail(params)).resolves.toBe(false);
    const line = String(warn.mock.calls[0][0]);
    expect(line).toContain(
      '403 Forbidden (validation_error: The mail.frapp.live domain',
    );
    expect(line).toContain('<address>');
    expect(line).not.toContain('someone@example.com');
  });

  it('reports failure and swallows a network error', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('network down'));
    const warnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);

    const provider = new ResendEmailProvider({
      apiKey: 're_test',
      fromAddress: 'Frapp <invites@mail.frapp.live>',
    });

    await expect(provider.sendInviteEmail(params)).resolves.toBe(false);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0]).toHaveLength(1);
    expect(String(warnSpy.mock.calls[0][0])).toContain(
      'Resend invite email send failed',
    );
    expect(String(warnSpy.mock.calls[0][0])).toContain('network down');
    expect(String(warnSpy.mock.calls[0][0])).not.toContain(params.joinUrl);
    expect(String(warnSpy.mock.calls[0][0])).not.toContain(params.to);
  });

  it('escapes HTML in the role name', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response(null, { status: 200 }));

    const provider = new ResendEmailProvider({
      apiKey: 're_test',
      fromAddress: 'Frapp <invites@mail.frapp.live>',
    });

    await provider.sendInviteEmail({
      ...params,
      role: '<script>alert(1)</script>',
    });

    const body = JSON.parse((fetchMock.mock.calls[0][1] as any).body);
    expect(body.html).not.toContain('<script>');
    expect(body.html).toContain('&lt;script&gt;');
  });

  describe('school codes (#5929)', () => {
    const school = {
      to: 'student@rpi.edu',
      code: '042917',
      schoolName: 'Rensselaer Polytechnic Institute',
      validMinutes: 10,
    };

    it('sends the code in the subject and body, and no link', async () => {
      const fetchMock = jest
        .spyOn(global, 'fetch')
        .mockResolvedValue(new Response(null, { status: 200 }));
      const provider = new ResendEmailProvider({
        apiKey: 're_test',
        fromAddress: 'Frapp <invites@mail.frapp.live>',
      });

      await expect(provider.sendSchoolCodeEmail(school)).resolves.toBe(true);

      const body = JSON.parse((fetchMock.mock.calls[0][1] as any).body);
      expect(body.to).toBe('student@rpi.edu');
      expect(body.subject).toBe(
        '042917 is your Frapp code for Rensselaer Polytechnic Institute',
      );
      expect(body.html).toContain('042917');
      expect(body.html).not.toContain('<a ');
      expect(body.text).toContain('042917');
      expect(body.text).toContain('It works for 10 minutes.');
    });

    it('reports a refused send as false, never throwing', async () => {
      jest
        .spyOn(global, 'fetch')
        .mockResolvedValue(new Response(null, { status: 403 }));
      jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      const provider = new ResendEmailProvider({
        apiKey: 're_test',
        fromAddress: 'Frapp <invites@mail.frapp.live>',
      });

      await expect(provider.sendSchoolCodeEmail(school)).resolves.toBe(false);
    });
  });

  it('sends the waitlist confirmation with the founding offer and a reply-to (#7520)', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response(null, { status: 200 }));
    const provider = new ResendEmailProvider({
      apiKey: 're_test',
      fromAddress: 'Frapp <invites@mail.frapp.live>',
    });

    await expect(
      provider.sendWaitlistJoinedEmail({
        to: 'president@example.com',
        foundingCount: 25,
      }),
    ).resolves.toBe(true);

    const body = JSON.parse((fetchMock.mock.calls[0][1] as any).body);
    expect(body.to).toBe('president@example.com');
    expect(body.subject).toBe('You are on the Frapp waitlist');
    expect(body.reply_to).toBe('team@frapp.live');
    for (const part of [body.text, body.html]) {
      expect(part).toContain(
        'The first 25 chapters on the list are founding chapters, and their first semester is free.',
      );
      expect(part).toContain('To come off the list, reply to this email.');
      expect(part).not.toContain('Signet');
    }
  });
});
