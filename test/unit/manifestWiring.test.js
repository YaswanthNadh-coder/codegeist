import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { validate as validateForgeManifest } from '@forge/manifest';
import { describe, expect, it } from 'vitest';
import * as handlers from '../../src/index.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const MANIFEST_PATH = path.join(ROOT, 'manifest.yml');

describe('manifest.yml wiring & Forge schema validation', () => {
  const manifest = yaml.load(fs.readFileSync(MANIFEST_PATH, 'utf8'));

  it('exports every manifest function handler from src/index.js', () => {
    const fnModules = manifest.modules.function || [];
    expect(fnModules.length).toBeGreaterThan(0);

    for (const fn of fnModules) {
      expect(fn.handler).toMatch(/^index\./);
      const exportName = fn.handler.slice('index.'.length);
      expect(typeof handlers[exportName]).toBe('function');
    }
  });

  it('wires every rovo:agent, rovo:mcp, and rovo:skill action reference to a declared action', () => {
    const actionKeys = new Set((manifest.modules.action || []).map((a) => a.key));

    for (const agent of manifest.modules['rovo:agent'] || []) {
      for (const actKey of agent.actions || []) {
        expect(actionKeys.has(actKey)).toBe(true);
      }
    }

    for (const mcp of manifest.modules['rovo:mcp'] || []) {
      expect(mcp.name.length).toBeLessThanOrEqual(30);
      expect(mcp.tools.length).toBeLessThanOrEqual(50);
      for (const toolKey of mcp.tools || []) {
        expect(toolKey.length).toBeLessThan(64);
        expect(actionKeys.has(toolKey)).toBe(true);
      }
    }

    for (const skill of manifest.modules['rovo:skill'] || []) {
      for (const toolKey of skill.dependencies?.tools || []) {
        expect(actionKeys.has(toolKey)).toBe(true);
      }
    }
  });

  it('keeps permissions.external absent (Runs on Atlassian, zero egress)', () => {
    expect(manifest.permissions?.external).toBeUndefined();
  });

  it('validates app.rovo metadata constraints for rovo:mcp and rovo:skill', () => {
    const rovo = manifest.app?.rovo;
    expect(rovo).toBeDefined();
    expect(rovo.tag.length).toBeGreaterThanOrEqual(1);
    expect(rovo.tag.length).toBeLessThanOrEqual(8);
    expect(rovo.description.length).toBeGreaterThanOrEqual(1);
    expect(rovo.description.length).toBeLessThanOrEqual(100);
    expect(Array.isArray(rovo.keywords)).toBe(true);
    expect(rovo.keywords.join('').length).toBeLessThanOrEqual(50);
  });

  it('declares multi-app compatibility (jira required, confluence optional) for shared KVS storage', () => {
    expect(manifest.app?.compatibility).toEqual({
      jira: { required: true },
      confluence: { required: false },
    });
  });

  it('passes @forge/manifest schema validation cleanly (allowing app.rovo accepted by forge lint 16.2.0)', async () => {
    const result = await validateForgeManifest(false, MANIFEST_PATH);
    const unexpectedErrors = result.errors.filter(
      (e) => e.message !== "app should NOT have additional property 'rovo'"
    );
    expect(unexpectedErrors).toEqual([]);
  }, 15000);
});
