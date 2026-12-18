import { load } from 'cheerio';

import type { DataItem } from '@/types';
import { parseDate } from '@/utils/time';

import { applySourceImportance } from '../_finance/source-importance';
import type { Jin10RawItem } from './filters';
import { withJin10HotCategory } from './hot';

export const FLASH_DETAIL_PREFIX = 'https://flash.jin10.com/detail';

export const CHANNEL_MAP: Record<number, string> = {
    1: '外汇/贵金属',
    2: '期货',
    3: '全球市场',
    4: 'A股',
    5: '英文',
};

const rLeadingTitle = /^((?:<[^>]+>)*)【(.*?)】/;
const rBrTag = /<br\s*\/?>/gi;
const rTrailingOpenTag = /<([a-z][a-z0-9]*)(?:\s[^>]*)?>\s*$/i;
const rLeadingCloseTag = /^\s*<\/([a-z][a-z0-9]*)>\s*/i;

const stripHtml = (html: string) => {
    const trimmed = html.trim();
    if (!trimmed || (!trimmed.includes('<') && !trimmed.includes('&'))) {
        return trimmed;
    }
    return load(trimmed.replaceAll(rBrTag, ' '), null, false).text().trim();
};

const stripLeadingBracket = (html: string, prefixTags: string, matchedLength: number) => {
    let prefix = prefixTags;
    let rest = html.slice(matchedLength);

    // Peel matching empty wrapper tags (e.g. <b></b> or <p><b></b></p>) left by removing 【...】.
    while (prefix) {
        const openMatch = prefix.match(rTrailingOpenTag);
        const closeMatch = rest.match(rLeadingCloseTag);
        if (!openMatch || !closeMatch || openMatch[1].toLowerCase() !== closeMatch[1].toLowerCase()) {
            break;
        }
        prefix = prefix.slice(0, openMatch.index);
        rest = rest.slice(closeMatch[0].length);
    }

    return prefix + rest;
};

export const extractFlashData = (response: { data?: Jin10RawItem[] }): Jin10RawItem[] => {
    if (!Array.isArray(response?.data)) {
        throw new TypeError('Jin10 API returned an unexpected response');
    }
    return response.data;
};

export const hasFlashContent = (item: Jin10RawItem) => item.type !== 1 && Boolean(stripHtml(item.data?.content ?? '') || item.data?.pic || stripHtml(item.data?.title ?? '') || stripHtml(item.data?.vip_title ?? ''));

export const buildFlashLink = (item: Jin10RawItem) => item.data?.source_link || item.data?.link || (item.id ? `${FLASH_DETAIL_PREFIX}/${item.id}` : undefined);

export const collectFlashImages = (item: Jin10RawItem): string[] => {
    const images: string[] = [];
    if (item.data?.pic) {
        images.push(item.data.pic);
    }
    const remarks = item.remark ?? [];
    for (const r of remarks) {
        if (r.pic) {
            images.push(r.pic);
        }
    }
    return images;
};

const IMAGE_MIME_TYPES: Record<string, string> = {
    png: 'image/png',
    gif: 'image/gif',
    webp: 'image/webp',
};

export const getImageMimeType = (url: string): string => {
    const ext = url.replace(/\?.*$/, '').split('.').pop()?.toLowerCase();
    return IMAGE_MIME_TYPES[ext ?? ''] || 'image/jpeg';
};

export type FlashDescriptionInput = {
    baseTitle: string;
    body: string;
    source?: string;
    sourceLink?: string;
    images?: string[];
};

export const splitJin10FlashText = (item: Jin10RawItem, keepBrackets = false): { title: string; body: string } => {
    const data = item.data ?? {};
    const rawContent = data.content ?? '';
    let body = rawContent;

    const dedicatedTitle = stripHtml(data.title ?? '');
    const titleMatch = rawContent.match(rLeadingTitle);
    const bracketTitle = titleMatch ? stripHtml(titleMatch[2]) : '';
    const vipTitle = stripHtml(data.vip_title ?? '');

    if (dedicatedTitle) {
        if (titleMatch && bracketTitle === dedicatedTitle) {
            body = stripLeadingBracket(rawContent, titleMatch[1], titleMatch[0].length);
        }
        return { title: dedicatedTitle, body };
    }

    if (bracketTitle) {
        body = stripLeadingBracket(rawContent, titleMatch![1], titleMatch![0].length);
        return {
            title: keepBrackets ? `【${bracketTitle}】` : bracketTitle,
            body: body.trim(),
        };
    }

    if (vipTitle) {
        return { title: vipTitle, body };
    }

    return { title: stripHtml(rawContent), body: rawContent };
};

export const splitJin10BracketTitle = (item: Jin10RawItem): { title: string; body: string } => splitJin10FlashText(item);

export const extractFlashCategories = (item: Jin10RawItem, options?: { includeChannels?: boolean }): string[] => {
    const tags: string[] = [];
    const channels = item.channel ?? [];
    const remarks = item.remark ?? [];
    if (options?.includeChannels !== false) {
        for (const ch of channels) {
            const name = CHANNEL_MAP[ch];
            if (name) {
                tags.push(name);
            }
        }
    }
    for (const remark of remarks) {
        if (remark.type === 'quotes') {
            if (remark.title) {
                tags.push(remark.title);
            }
        } else {
            if (remark.category_name) {
                tags.push(remark.category_name);
            }
            if (remark.title && remark.title !== '相关链接') {
                tags.push(remark.title);
            }
        }
        if (remark.symbol) {
            tags.push(remark.symbol);
        }
    }
    return [...new Set(tags)];
};

export const buildFlashDescription = ({ baseTitle, body, source, sourceLink, images = [] }: FlashDescriptionInput): string => {
    const parts = [`<p style="margin: 0 0 10px 0;"><strong><u>${baseTitle}</u></strong></p>`];
    for (const pic of images) {
        parts.push(`<p style="margin: 0 0 10px 0;"><img src="${pic}" alt="配图" style="max-width: 100%; border-radius: 4px;"></p>`);
    }
    parts.push(`<p style="margin: 0 0 10px 0; line-height: 1.6; color: #333;">${body}</p>`);
    if (source || sourceLink) {
        const label = source || '查看原文';
        const inner = sourceLink ? `<a href="${sourceLink}" target="_blank">${label}</a>` : label;
        parts.push(`<p style="margin: 8px 0 0 0; color: #666; font-size: 0.9em;">来源: ${inner}</p>`);
    }
    return parts.join('');
};

export const mapClassicJin10FlashItem = (
    item: Jin10RawItem,
    options: {
        guidPrefix: string;
        link?: string;
        keepBrackets?: boolean;
        includeChannels?: boolean;
        extraCategories?: string[];
    }
): DataItem => {
    const { title: parsedTitle, body } = splitJin10FlashText(item, options.keepBrackets);
    const isImportant = item.important === 1;
    const images = collectFlashImages(item);
    const [firstImage] = images;
    const title = parsedTitle || (firstImage ? '[图片]' : '');
    const category = withJin10HotCategory([...new Set([...extractFlashCategories(item, { includeChannels: options.includeChannels }), ...(options.extraCategories ?? [])])], item.hot);

    return applySourceImportance(
        {
            title,
            description: buildFlashDescription({
                baseTitle: title,
                body,
                source: item.data?.source,
                sourceLink: item.data?.source_link,
                images,
            }),
            pubDate: parseDate(item.time ?? '', 8),
            link: options.link ?? buildFlashLink(item),
            guid: `${options.guidPrefix}${item.id}`,
            category,
            author: item.data?.source || '金十数据',
            ...(firstImage && {
                image: firstImage,
                enclosure_url: firstImage,
                enclosure_type: getImageMimeType(firstImage),
            }),
        },
        [
            {
                source: 'jin10',
                field: 'important',
                value: item.important,
                label: '重要',
                normalized: isImportant ? 'important' : 'normal',
            },
        ]
    );
};
