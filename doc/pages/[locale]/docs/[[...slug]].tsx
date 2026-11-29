// Locked manifest (#2653 Decision 4, i18n addendum): the locale-prefixed
// counterpart of pages/docs/[[...slug]].tsx, retained for explicit host route
// ownership; zfb also serves package-injected dynamic routes in dev. Self-contained: only the
// sanctioned package entrypoints — no `pages/lib`, no `@/config`. The
// `virtual:zudo-doc-chrome-bindings` import is unconditional, just like the
// default-locale stub: the routes plugin supplies `{}` when no host module is
// configured. Mirrors
// the package's own `routes/locale-docs-slug.tsx` shape, rebuilt from the
// route-context payload instead of the package-internal `_context.js`.
//
// Per-locale content dir + fallback notice (ported from
// packages/zudo-doc/src/routes/locale-docs-slug.tsx and the showcase's
// pages/[locale]/docs/[[...slug]].tsx): each route carries the locale's own
// content directory (`getLocaleConfig(locale).dir`) and an `isFallback` flag.
// A page that only exists in the default locale is served as an untranslated
// FALLBACK — it must (a) read doc-history from the DEFAULT-locale content dir
// (not the translated one, which has no such file), and (b) thread
// `isFallback` so the chrome renders the "not translated yet" notice. Dropping
// either — as this stub previously did by hardcoding `docsDir` for every
// locale and never passing `isFallback` — silently breaks translated pages.
//
// docHistory note: same as the default-locale stub — when docHistory is
// selected, the generator patches this file too.

import type { PageContext, PathsContext, StaticPropsContext } from "@takazudo/zfb/content";
import type { JSX } from "@takazudo/zfb/zudo-react/jsx-runtime";
import { routeContext } from "virtual:zudo-doc-route-context";
import {
  getDocPageStaticProps,
  type RouteContextPayload,
} from "@takazudo/zudo-doc/route-context";
import { createChromeLoader } from "@takazudo/zudo-doc/chrome";
import { DocHistoryBoundary as DocHistory } from "@takazudo/zudo-doc/doc-history-area";
import { defineChromeBindings } from "@takazudo/zudo-doc/chrome-bindings";
import type { DocPageBaseProps, DocRouteProps } from "@takazudo/zudo-doc/doc-page-props";
// STATIC import — same island-reachability reason as the default-locale stub
// (see pages/docs/[[...slug]].tsx). /ja/docs/playground embeds the same
// `<Playground>` island, so this route needs the scanner-visible chain too.
import { chromeBindings } from "../../../src/chrome-bindings";

const payload = routeContext as unknown as RouteContextPayload;
const { settings } = payload;
const loadPage = createChromeLoader(payload, {
  ...chromeBindings,
  ...defineChromeBindings({ DocHistory }),
});

export const frontmatter = { title: "Docs" };

interface LocaleDocPageExtra {
  contentDir: string;
  isFallback: boolean;
}

type DocPageProps = DocRouteProps & LocaleDocPageExtra;

export async function paths({ content }: PathsContext): Promise<
  Array<{
    params: { locale: string; slug: string[] };
    props: DocPageProps;
  }>
> {
  const { routeCtx } = await loadPage(content);
  const result: Array<{
    params: { locale: string; slug: string[] };
    props: DocPageProps;
  }> = [];

  for (const locale of Object.keys(routeCtx.settings.locales)) {
    const contentDir =
      routeCtx.getLocaleConfig(locale)?.dir ?? routeCtx.settings.docsDir;
    const source = routeCtx.resolveNavSource(locale, undefined, {
      applyDefaultLocaleOnlyFilter: true,
      keepUnlisted: true,
    });
    for (const item of routeCtx.buildDocRouteEntries({
      source,
      locale,
      routeSig: `locale-docs;${locale}`,
    })) {
      // Fallback pages exist only in the default locale, so their
      // doc-history lives under the EN docsDir; translated pages read
      // their own locale dir.
      const extra: LocaleDocPageExtra = {
        contentDir: item.isFallback ? routeCtx.settings.docsDir : contentDir,
        isFallback: item.isFallback,
      };
      result.push({
        params: { locale, slug: item.slugParams },
        props: { ...(item.props as DocRouteProps), ...extra },
      });
    }
  }

  return result;
}

export const getStaticProps = (ctx: StaticPropsContext) => getDocPageStaticProps(ctx, settings);

type PageArgs = DocPageBaseProps &
  LocaleDocPageExtra & { params: { locale: string; slug: string[] } };

export default async function LocaleDocsPage(
  props: PageArgs,
  { content }: PageContext,
): Promise<JSX.Element> {
  const { chrome } = await loadPage(content);
  return chrome.renderDocPage(props, {
    locale: props.params.locale,
    isFallback: props.isFallback,
    docHistoryContentDir: props.contentDir,
  });
}
