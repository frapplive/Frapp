import {
  All,
  Controller,
  Get,
  Header,
  Logger,
  Req,
  Res,
  UseGuards,
  VERSION_NEUTRAL,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiExcludeController } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { toNodeHandler } from '@modelcontextprotocol/node';
import type { Response } from 'express';
import { ConnectedAppService } from '../../application/services/connected-app/connected-app.service';
import { UnavailableError } from '#domain/errors/domain-error';
import { logThrowable } from '../../infrastructure/observability/log-throwable';
import { McpAuthGuard, type McpRequest } from '../guards/mcp-auth.guard';
import { authIssuer } from '../guards/supabase-auth.guard';
import { MCP_SCOPE, mcpAddress } from '../mcp/mcp-address';
import { buildMcpServer } from '../mcp/mcp-server';

/**
 * Requests one connection may make a minute. An app sends about six to open a
 * conversation before it asks anything, and all of them are posts, which the
 * ordinary write limit would stop at the fifth conversation.
 */
const REQUESTS_A_MINUTE = 120;

/**
 * The MCP server a member's own AI app talks to (#8039; `spec/behavior/ai.md`
 * § Connected AI apps), at `/mcp` with no version: its address is pasted into
 * other people's apps, so it never moves. Not a Frapp client's route, so it is
 * left out of the API contract.
 */
@ApiExcludeController()
@Controller({ version: VERSION_NEUTRAL })
export class McpController {
  private readonly logger = new Logger(McpController.name);

  constructor(
    private readonly apps: ConnectedAppService,
    private readonly config: ConfigService,
  ) {}

  /** Every request is whole in itself: no session is kept between two. */
  @All('mcp')
  @UseGuards(McpAuthGuard)
  @Throttle({
    read: { limit: REQUESTS_A_MINUTE, ttl: 60_000 },
    write: { limit: REQUESTS_A_MINUTE, ttl: 60_000 },
  })
  async serve(@Req() request: McpRequest, @Res() response: Response) {
    const live = request.aiConnection!;
    const tools = await this.apps.toolsFor(live);
    const report = (error: Error) =>
      logThrowable(this.logger, 'warn', 'mcp: a request was not served', error);
    const handler = createMcpHandler(
      () =>
        buildMcpServer(live, tools, (tool, args) =>
          this.apps.ask(tool, args, live),
        ),
      // The questions never change while an app is connected, so there is
      // nothing for it to stay on the line for.
      { maxSubscriptions: 1, onerror: report },
    );
    await toNodeHandler(handler, { onerror: report })(
      request,
      response,
      request.body,
    );
  }

  /**
   * Who signs members in to `/mcp` (RFC 9728). Apps look at either address:
   * the server's own, or the host's.
   */
  @Get([
    '.well-known/oauth-protected-resource',
    '.well-known/oauth-protected-resource/mcp',
  ])
  @Header('Cache-Control', 'public, max-age=300')
  metadata() {
    const issuer = authIssuer(this.config);
    if (!issuer) throw new UnavailableError('Sign-in is not set up.');
    return {
      resource: mcpAddress(this.config),
      resource_name: 'Frapp',
      authorization_servers: [issuer],
      scopes_supported: [MCP_SCOPE],
      bearer_methods_supported: ['header'],
    };
  }
}
