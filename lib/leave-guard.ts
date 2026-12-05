import {
    navigationKindForClick,
    type ClickInfo,
    type LinkInfo,
} from './navigation-progress';

/**
 * Whether a click on `link` takes this tab to another page of the app,
 * unmounting a form (and its unsaved changes) on the current one.
 *
 * Not: links opened in another tab or downloaded, links to the same page
 * (another query or #anchor keeps the form mounted), and links to other sites,
 * which unload the page and so get the browser's own `beforeunload` warning.
 */
export function clickLeavesPage(
    click: ClickInfo,
    link: LinkInfo,
    currentHref: string,
): boolean {
    return navigationKindForClick(click, link, currentHref) === 'page';
}
