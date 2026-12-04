import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  detectEditors,
  isSpriteCookApiKeyMcpUrl,
  writeClaudeCodeConfig,
  writeGrokConfig,
} from '../src/editors.mjs';


function withEnv(overrides, fn) {
  const previous = {};
  for (const [key, value] of Object.entries(overrides)) {
    previous[key] = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    return fn();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}


test('Claude Code is an OAuth client, so setup does not ask for an API key', () => {
  const claudeCode = detectEditors().find((editor) => editor.name === 'Claude Code');
  assert.equal(claudeCode.authMode, 'oauth');
});


test('writeClaudeCodeConfig writes the Claude OAuth endpoint without an API key', () => {
  const root = mkdtempSync(join(tmpdir(), 'spritecook-claude-'));
  const configPath = join(root, '.claude.json');

  try {
    withEnv({ SPRITECOOK_API_URL: undefined, SPRITECOOK_MCP_URL: undefined }, () => {
      writeClaudeCodeConfig(configPath);
    });
    const config = JSON.parse(readFileSync(configPath, 'utf-8'));
    assert.deepEqual(config.mcpServers.spritecook, {
      type: 'http',
      url: 'https://mcp.spritecook.ai/mcp/claude',
    });
    assert.doesNotMatch(readFileSync(configPath, 'utf-8'), /Authorization|Bearer|sc_live_/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});


test('writeClaudeCodeConfig follows local API and MCP overrides', () => {
  const root = mkdtempSync(join(tmpdir(), 'spritecook-claude-'));
  const configPath = join(root, '.claude.json');

  try {
    withEnv({ SPRITECOOK_API_URL: 'http://localhost:8000', SPRITECOOK_MCP_URL: undefined }, () => {
      writeClaudeCodeConfig(configPath);
    });
    let config = JSON.parse(readFileSync(configPath, 'utf-8'));
    assert.equal(config.mcpServers.spritecook.url, 'http://localhost:8000/mcp/claude');

    withEnv({ SPRITECOOK_API_URL: 'http://localhost:8000', SPRITECOOK_MCP_URL: 'http://localhost:8100/' }, () => {
      writeClaudeCodeConfig(configPath);
    });
    config = JSON.parse(readFileSync(configPath, 'utf-8'));
    assert.equal(config.mcpServers.spritecook.url, 'http://localhost:8100/mcp/claude');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});


test('writeClaudeCodeConfig replaces an API-key entry and removes keyless API-key entries', () => {
  const root = mkdtempSync(join(tmpdir(), 'spritecook-claude-'));
  const configPath = join(root, '.claude.json');
  const projectDir = join(root, 'game');
  const projectKey = projectDir.replace(/\\/g, '/');
  writeFileSync(configPath, JSON.stringify({
    numStartups: 3,
    mcpServers: {
      spritecook: {
        type: 'http',
        url: 'https://api.spritecook.ai/mcp/',
        headers: { Authorization: 'Bearer sc_live_old' },
      },
      generate: { type: 'http', url: 'https://api.spritecook.ai/mcp' },
      keyed: {
        type: 'http',
        url: 'https://api.spritecook.ai/mcp',
        headers: { Authorization: 'Bearer sc_live_keep' },
      },
      other: { type: 'http', url: 'https://example.test/mcp' },
    },
    projects: {
      [projectKey]: {
        mcpServers: {
          spritecook: { type: 'http', url: 'https://api.spritecook.ai/mcp/' },
          unrelated: { type: 'stdio', command: 'node' },
        },
      },
      '/somewhere/else': {
        mcpServers: { generate: { type: 'http', url: 'https://api.spritecook.ai/mcp' } },
      },
    },
  }), 'utf-8');

  try {
    withEnv({ SPRITECOOK_API_URL: undefined, SPRITECOOK_MCP_URL: undefined }, () => {
      writeClaudeCodeConfig(configPath, { projectDir });
    });
    const config = JSON.parse(readFileSync(configPath, 'utf-8'));
    assert.equal(config.numStartups, 3);
    assert.deepEqual(config.mcpServers.spritecook, {
      type: 'http',
      url: 'https://mcp.spritecook.ai/mcp/claude',
    });
    assert.equal(config.mcpServers.generate, undefined);
    assert.equal(config.mcpServers.keyed.headers.Authorization, 'Bearer sc_live_keep');
    assert.equal(config.mcpServers.other.url, 'https://example.test/mcp');
    assert.equal(config.projects[projectKey].mcpServers.spritecook, undefined);
    assert.equal(config.projects[projectKey].mcpServers.unrelated.command, 'node');
    // Other projects are left alone.
    assert.ok(config.projects['/somewhere/else'].mcpServers.generate);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});


test('isSpriteCookApiKeyMcpUrl matches only the API-key endpoint', () => {
  withEnv({ SPRITECOOK_API_URL: undefined, SPRITECOOK_MCP_URL: undefined }, () => {
    assert.equal(isSpriteCookApiKeyMcpUrl('https://api.spritecook.ai/mcp'), true);
    assert.equal(isSpriteCookApiKeyMcpUrl('https://api.spritecook.ai/mcp/'), true);
    assert.equal(isSpriteCookApiKeyMcpUrl('https://mcp.spritecook.ai/mcp'), true);
    assert.equal(isSpriteCookApiKeyMcpUrl('https://mcp.spritecook.ai/mcp/claude'), false);
    assert.equal(isSpriteCookApiKeyMcpUrl('https://api.spritecook.ai/mcp/oauth'), false);
    assert.equal(isSpriteCookApiKeyMcpUrl('https://example.test/mcp'), false);
    assert.equal(isSpriteCookApiKeyMcpUrl(undefined), false);
  });
});


test('writeGrokConfig uses host-managed OAuth without writing an API key', () => {
  const root = mkdtempSync(join(tmpdir(), 'spritecook-grok-'));
  const configPath = join(root, '.grok', 'config.toml');
  const previousApiUrl = process.env.SPRITECOOK_API_URL;
  process.env.SPRITECOOK_API_URL = 'https://example.test';

  try {
    writeGrokConfig(configPath);
    const content = readFileSync(configPath, 'utf-8');
    assert.match(content, /\[mcp_servers\.spritecook\]/);
    assert.match(content, /url = "https:\/\/example\.test\/mcp\/oauth"/);
    assert.match(content, /enabled = true/);
    assert.doesNotMatch(content, /Authorization|Bearer|sc_live_/);
  } finally {
    if (previousApiUrl === undefined) delete process.env.SPRITECOOK_API_URL;
    else process.env.SPRITECOOK_API_URL = previousApiUrl;
    rmSync(root, { recursive: true, force: true });
  }
});


test('writeGrokConfig replaces only the existing SpriteCook block', () => {
  const root = mkdtempSync(join(tmpdir(), 'spritecook-grok-'));
  const configPath = join(root, 'config.toml');
  writeFileSync(
    configPath,
    '[models]\ndefault = "grok-build"\n\n[mcp_servers.spritecook]\nurl = "https://old.example/mcp"\n\n',
    'utf-8',
  );

  try {
    writeGrokConfig(configPath);
    const content = readFileSync(configPath, 'utf-8');
    assert.match(content, /\[models\]\ndefault = "grok-build"/);
    assert.equal((content.match(/\[mcp_servers\.spritecook\]/g) || []).length, 1);
    assert.doesNotMatch(content, /old\.example/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
