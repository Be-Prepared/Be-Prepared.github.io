import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import vm from 'node:vm';
import {
    CONTENT_SECURITY_POLICY,
    OLD_SAFARI_CONTENT_SECURITY_POLICY,
} from './content-security-policy';
import { contentSecurityPolicyScript } from './content-security-policy-script';

const APPLE = 'Apple Computer, Inc.';

interface Browser {
    vendor: string;
    containerQueries?: boolean;
    noCss?: boolean;
    noHead?: boolean;
}

// Runs csp.js against a fake page and reports what it did.
function run(browser: Browser) {
    const added: { httpEquiv?: string; content?: string; parentNode?: any }[] =
        [];
    let stopped = false;
    const head = {
        appendChild(element: any) {
            element.parentNode = head;
            added.push(element);
        },
    };
    const context: any = {
        navigator: { vendor: browser.vendor },
        document: {
            head: browser.noHead ? null : head,
            createElement: () => ({}),
        },
        window: {
            stop: () => {
                stopped = true;
            },
        },
    };

    if (!browser.noCss) {
        context.CSS = {
            supports: (property: string, value: string) =>
                property === 'container-type' && value === 'inline-size'
                    ? !!browser.containerQueries
                    : true,
        };
    }

    let error: unknown = null;

    try {
        vm.runInNewContext(contentSecurityPolicyScript(), context);
    } catch (e) {
        error = e;
    }

    return { added, stopped, error };
}

function policyFor(browser: Browser) {
    const { added, stopped, error } = run(browser);
    assert.equal(error, null);
    assert.equal(stopped, false);
    assert.equal(added.length, 1);
    assert.equal(added[0].httpEquiv, 'Content-Security-Policy');

    return added[0].content;
}

describe('csp.js', () => {
    it('gives modern browsers exactly the strict policy', () => {
        for (const browser of [
            { vendor: 'Google Inc.', containerQueries: true },
            { vendor: '', containerQueries: true },
            { vendor: APPLE, containerQueries: true },
        ]) {
            assert.equal(policyFor(browser), CONTENT_SECURITY_POLICY);
        }
    });

    it("adds 'unsafe-eval' for Safari's engine before 16", () => {
        const policy = policyFor({ vendor: APPLE, containerQueries: false });
        assert.equal(policy, OLD_SAFARI_CONTENT_SECURITY_POLICY);
        assert.match(
            policy!,
            /(^|; )script-src 'self' 'wasm-unsafe-eval' 'unsafe-eval' /
        );
    });

    it('never loosens the policy for other engines', () => {
        // Chrome 97-104 and Firefox 102-109 have no container queries but
        // understand 'wasm-unsafe-eval'.
        for (const vendor of ['Google Inc.', '']) {
            assert.equal(
                policyFor({ vendor, containerQueries: false }),
                CONTENT_SECURITY_POLICY
            );
        }
    });

    it('uses the strict policy when detection fails', () => {
        assert.equal(
            policyFor({ vendor: APPLE, noCss: true }),
            CONTENT_SECURITY_POLICY
        );
    });

    it('stops loading when the policy cannot be added', () => {
        const { added, stopped, error } = run({
            vendor: 'Google Inc.',
            containerQueries: true,
            noHead: true,
        });
        assert.equal(added.length, 0);
        assert.equal(stopped, true);
        assert.match(String(error), /could not be added/);
    });

    it('differs from the strict policy only by allowing eval', () => {
        assert.notEqual(
            OLD_SAFARI_CONTENT_SECURITY_POLICY,
            CONTENT_SECURITY_POLICY
        );
        assert.equal(
            OLD_SAFARI_CONTENT_SECURITY_POLICY.replace(" 'unsafe-eval'", ''),
            CONTENT_SECURITY_POLICY
        );
        assert.doesNotMatch(CONTENT_SECURITY_POLICY, /'unsafe-eval'/);
    });

    it('is old-style JavaScript that old Safari can parse', () => {
        const code = contentSecurityPolicyScript().replace(
            /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\/\/[^\n]*/g,
            '""'
        );
        assert.doesNotMatch(code, /=>|`|\b(let|const|class|async|await)\b/);
    });
});
