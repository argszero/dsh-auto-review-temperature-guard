/**
 * The peer range is a claim about which installed runtimes this plugin loads
 * into, so it is asserted rather than described.
 *
 * Two readings have to agree. The gate and `pnpm` resolve a prerelease range
 * with `includePrerelease: true` while plain `npm` does not, so a range can
 * admit a version under one consumer and reject it under another — the same
 * artifact then installs for one user and not the next. Every version below is
 * therefore checked twice, and a disagreement fails the arm rather than being
 * left to whichever package manager the reader happens to use.
 *
 * What the range covers is a **line**, not a list. Pinning the exact versions
 * published today would drop the guard on the next patch release of a line it
 * already works on, so a later prerelease or final release inside a covered
 * line is admitted deliberately, and that is asserted too rather than left
 * implicit.
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { satisfies } from 'semver'

const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const LLM = manifest.peerDependencies['@deepseek-ai/dsh-llm']
const CORDIS = manifest.peerDependencies['@deepseek-ai/cordis']

/** Published `@deepseek-ai/dsh-llm` versions on the lines this package covers. */
const LLM_COVERED = [
  '0.2.1-rc.3', '0.2.1-rc.4', '0.2.1-rc.5',
  '0.2.2-alpha.2', '0.2.2-alpha.3', '0.2.2-rc.1', '0.2.2-rc.2', '0.2.2-rc.3', '0.2.2-rc.4', '0.2.2-rc.5',
  '0.2.3-alpha.1', '0.2.3-alpha.2', '0.2.3-alpha.3',
]

/** Versions the range must refuse: below the floor, or on a line it does not cover. */
const LLM_EXCLUDED = [
  '0.2.0-rc.2', '0.2.1-alpha.1', '0.2.1-alpha.5', '0.2.1-rc.1', '0.2.1-rc.2',
  '0.2.4-alpha.1', '0.3.0-rc.1',
]

/** Later releases inside a covered line, which the range admits on purpose. */
const LLM_LATER_IN_LINE = ['0.2.1', '0.2.1-rc.6', '0.2.2', '0.2.2-rc.6', '0.2.3-alpha.4', '0.2.3']

/** Every reading a consumer may use; a version must land the same way in each. */
function admits(range, version) {
  return {
    npm: satisfies(version, range),
    prerelease: satisfies(version, range, { includePrerelease: true }),
  }
}

describe('the dsh-llm peer range', () => {
  it('admits every published version on a covered line, under both readings', () => {
    for (const version of LLM_COVERED) {
      assert.deepEqual(admits(LLM, version), { npm: true, prerelease: true }, `${version} must be admitted by ${LLM}`)
    }
  })

  it('rejects every version below the floor or outside the covered lines', () => {
    for (const version of LLM_EXCLUDED) {
      assert.deepEqual(admits(LLM, version), { npm: false, prerelease: false }, `${version} must be rejected by ${LLM}`)
    }
  })

  it('admits a later release inside a covered line, so a patch does not drop the guard', () => {
    for (const version of LLM_LATER_IN_LINE) {
      assert.deepEqual(admits(LLM, version), { npm: true, prerelease: true }, `${version} is inside a covered line`)
    }
  })

  it('keeps the floor where the effect was measured', () => {
    // 0.2.1-rc.3 is the build the seam and the marker were read at; anything
    // older has never been measured and is not claimed.
    assert.equal(satisfies('0.2.1-rc.3', LLM), true)
    assert.equal(satisfies('0.2.1-rc.2', LLM), false)
  })
})

describe('the cordis peer range', () => {
  it('admits the cordis each covered line vendors', () => {
    // Measured from `vendor/cordis/package.json` at the release tags: 4.0.5,
    // 4.0.6-alpha.1, 4.0.6-alpha.2, 4.1.0 and 4.2.0-alpha.2.
    for (const version of ['4.0.5', '4.0.6-alpha.1', '4.0.6-alpha.2', '4.1.0', '4.2.0-alpha.2']) {
      assert.deepEqual(admits(CORDIS, version), { npm: true, prerelease: true }, `${version} must be admitted`)
    }
  })

  it('rejects a cordis the covered lines never install', () => {
    for (const version of ['4.0.1', '4.3.0', '5.0.0']) {
      assert.deepEqual(admits(CORDIS, version), { npm: false, prerelease: false }, `${version} must be rejected`)
    }
  })
})
