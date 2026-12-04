import { afterEach, describe, expect, it, vi } from 'vitest';
import { SmsIrProvider, renderSms } from '../../src/platform/sms/sms.js';

// Synthetic provider transport only. No request reaches SMS.ir.
const message = {
  to: '+989120000000',
  template: 'invite' as const,
  tokens: {
    name: 'همکار نمونه',
    workspace: 'فضای آزمایشی',
    link: 'https://taskdoone.ir/invite/phase4-synthetic-token',
  },
};
afterEach(() => vi.unstubAllGlobals());

describe('combined SMS.ir parameter and renderer audit', () => {
  it('forwards a synthetic name, workspace and path-form link without a live gateway request', async () => {
    const transport = vi
      .fn()
      .mockResolvedValue({ ok: true, json: async () => ({ status: 1, data: { messageId: 42 } }) });
    vi.stubGlobal('fetch', transport);
    const provider = new SmsIrProvider('synthetic-key', {
      otp: 1,
      otp_reset: 2,
      invite: 30303,
      alert: 4,
      password_reset: 5,
    });
    expect(
      await provider.send({ ...message, tokens: { ...message.tokens, link: 'phase4-synthetic-token' } }),
    ).toBe('42');
    expect(transport.mock.calls[0]?.[0]).toBe('https://api.sms.ir/v1/send/verify');
    expect(JSON.parse(transport.mock.calls[0]?.[1].body as string)).toEqual({
      mobile: '09120000000',
      templateId: 30303,
      parameters: [
        { name: 'NAME', value: 'همکار نمونه' },
        { name: 'WORKSPACE', value: 'فضای آزمایشی' },
        { name: 'LINK', value: 'phase4-synthetic-token' },
      ],
    });
  });

  it('bounds every invite parameter, keeping the complete link token and valid Unicode', async () => {
    const transport = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ status: 1 }) });
    vi.stubGlobal('fetch', transport);
    const provider = new SmsIrProvider('synthetic-key', {
      otp: 1,
      otp_reset: 2,
      invite: 3,
      alert: 4,
      password_reset: 5,
    });
    const link = 'x'.repeat(24);
    const label = 'الف'.repeat(8);
    await provider.send({
      ...message,
      tokens: { name: `${label}🙂 بعد`, inviter: 'ب'.repeat(30), workspace: 'ج'.repeat(30), link },
    });
    expect(JSON.parse(transport.mock.calls[0]?.[1].body as string).parameters).toEqual([
      { name: 'NAME', value: label },
      { name: 'INVITER', value: 'ب'.repeat(25) },
      { name: 'WORKSPACE', value: 'ج'.repeat(25) },
      { name: 'LINK', value: link },
    ]);
    await expect(provider.send({ ...message, tokens: { link: 'x'.repeat(26) } })).rejects.toThrow(
      'parameter limit',
    );
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it('personalizes the local invitation text with the supplied recipient name', () => {
    expect(renderSms(message)).toBe(
      'همکار نمونه عزیز، شما به فضای کاری «فضای آزمایشی» در تسک‌دون دعوت شده‌اید: https://taskdoone.ir/invite/phase4-synthetic-token',
    );
    expect(renderSms(message).includes(message.tokens.name)).toBe(true);
  });

  it('keeps unnamed invitations generic without inventing a recipient name', () => {
    expect(renderSms({ ...message, tokens: { workspace: 'فضای آزمایشی', link: message.tokens.link } })).toBe(
      'شما به فضای کاری «فضای آزمایشی» در تسک‌دون دعوت شده‌اید: https://taskdoone.ir/invite/phase4-synthetic-token',
    );
  });
});
