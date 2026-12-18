import { escapeText } from 'entities';

import type { Route } from '@/types';
import ofetch from '@/utils/ofetch';
import { parseDate } from '@/utils/time';

export const route: Route = {
    path: '/calendar/:section?',
    categories: ['finance'],
    example: '/wallstreetcn/calendar',
    parameters: { section: '`macrodatas` 或 `report`，默认为 `macrodatas`' },
    features: {
        requireConfig: false,
        requirePuppeteer: false,
        antiCrawler: false,
        supportBT: false,
        supportPodcast: false,
        supportScihub: false,
    },
    radar: [
        {
            source: ['wallstreetcn.com/calendar'],
        },
    ],
    name: '财经日历',
    maintainers: ['TonyRL'],
    handler,
    url: 'wallstreetcn.com/calendar',
};

const rootUrl = 'https://wallstreetcn.com';

const macrodataSuffix = {
    CA: 'CA10YR.OTC',
    CN: 'USDCNH.OTC',
    DE: 'DE30.OTC',
    FR: 'FR40.OTC',
    // HK: '',
    IT: 'EURUSD.OTC',
    JP: 'USDJPY.OTC',
    UK: 'UK100.OTC',
    US: 'DXY.OTC',
};

const getMacrodataUrl = (countryId, wscnTicker) => `${rootUrl}/data-analyse/${wscnTicker}/${macrodataSuffix[countryId]}`;

const hasValue = (value: unknown) => value !== undefined && value !== null && String(value).trim() !== '' && String(value).trim() !== '-';
const formatValue = (value?: string | number | null, unit: string = '') => (hasValue(value) ? `${value}${unit}` : '-');

const formatMacrodata = (item) => {
    const country = String(item.country ?? '').trim();
    const event = String(item.title ?? '').trim();
    const title = !country || event.startsWith(country) ? event : `${country} · ${event}`;
    const previous = hasValue(item.revised) ? item.revised : item.previous;
    const values = [item.actual, item.forecast, previous];
    const formatEscapedValue = (value: string | number | null | undefined) => (hasValue(value) ? escapeText(formatValue(value, item.unit ?? '')) : '-');
    const description = [
        `<p>${escapeText(title)}</p>`,
        `<p>重要性：${'★'.repeat(item.importance)}</p>`,
        ...(values.some(hasValue) ? [`<p>今值：${formatEscapedValue(item.actual)}<br/>预期：${formatEscapedValue(item.forecast)}<br/>前值：${formatEscapedValue(previous)}</p>`] : []),
        ...(item.foresight ? [`<p>${escapeText(item.foresight)}</p>`] : []),
    ].join('');
    return { title, description };
};

async function handler(ctx) {
    const { section = 'macrodatas' } = ctx.req.param();

    const link = `${rootUrl}/calendar`;
    const apiRootUrl = section === 'macrodatas' ? 'https://api-one-wscn.awtmt.com' : 'https://api-ddc-wscn.awtmt.com';
    const apiUrl = section === 'macrodatas' ? `${apiRootUrl}/apiv1/finance/macrodatas` : `${apiRootUrl}/finance/report/list`;
    const start = Temporal.Now.zonedDateTimeISO('Asia/Shanghai').startOfDay().epochMilliseconds / 1000;

    const response = await ofetch(apiUrl, {
        query:
            section === 'macrodatas'
                ? {
                      start,
                      end: start + 86399,
                  }
                : undefined,
    });

    const items =
        section === 'macrodatas'
            ? response.data.items.map((item) => ({
                  ...formatMacrodata(item),
                  link: item.uri && macrodataSuffix[item.country_id] && getMacrodataUrl(item.country_id, item.wscn_ticker),
                  guid: item.id,
                  pubDate: parseDate(item.public_date, 'X'),
                  category: item.country,
              }))
            : // report
              response.data.items
                  .map((item) => Object.fromEntries(response.data.fields.map((field, index) => [field, item[index]])))
                  .map((item) => ({
                      title: `${item.company_name} ${item.observation_date}`,
                      description: `${item.code} 预期EPS: ${formatValue(item.eps_estimate)} 实际EPS: ${formatValue(item.reported_eps)} 差异度: ${!hasValue(item.surprise) || item.surprise === -1 ? '-' : (item.surprise * 100).toFixed(2) + '%'}`,
                      link,
                      guid: item.id,
                      pubDate: parseDate(item.public_date, 'X'),
                  }));

    return {
        title: '华尔街见闻·财经日历',
        link,
        item: items,
        itunes_author: '华尔街见闻',
        image: 'https://static.wscn.net/wscn/_static/favicon.png',
        allowEmpty: true,
    };
}
