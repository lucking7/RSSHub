import type { Data, Route } from '@/types';
import { ViewType } from '@/types';
import got from '@/utils/got';
import { parseDate } from '@/utils/time';

import type { StockItem } from '../_finance/stock-card';
import { renderSectorAndStockCards } from '../_finance/stock-card';

const categories = {
    '100': '焦点',
    '101': '要闻',
    '102': '7*24全球直播',
    '103': '上市公司',
    '104': '中国公司',
    '105': '全球公司',
    '106': '商品',
    '107': '外汇',
    '108': '债券',
    '109': '基金',
    '110': '地区-中国',
    '111': '地区-美国',
    '112': '地区-欧元区',
    '113': '地区-英国',
    '114': '地区-日本',
    '115': '地区-加拿大',
    '116': '地区-澳洲',
    '117': '地区-新兴市场',
    '118': '央行-中国',
    '119': '央行-美联储',
    '120': '央行-欧洲',
    '121': '央行-英国',
    '122': '央行-日本',
    '123': '央行-加拿大',
    '124': '央行-澳洲',
    '125': '数据-中国',
    '126': '数据-美国',
    '127': '数据-欧元区',
    '128': '数据-英国',
    '129': '数据-日本',
    '130': '数据-加拿大',
    '131': '数据-澳洲',
    '110,111,112,113,114,115,116,117': '地区',
    '118,119,120,121,122,123,124': '全球央行',
    '125,126,127,128,129,130,131': '经济数据',
};

export const route: Route = {
    path: '/kuaixun/:category?',
    categories: ['finance'],
    view: ViewType.Notifications,
    example: '/eastmoney/kuaixun',
    parameters: {
        category: '分类代码，可选，见下表，留空默认为 102（7*24 全球直播）',
    },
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
            source: ['kuaixun.eastmoney.com/', 'kuaixun.eastmoney.com'],
        },
    ],
    name: '全球财经快讯',
    maintainers: ['luck'],
    handler,
    description: `获取东方财富全球财经快讯的实时信息。

### 分类代码

| 基础分类   | 代码  | 公司相关 | 代码 | 市场相关 | 代码 |
| ---------- | ----- | -------- | ---- | -------- | ---- |
| 7\\*24 直播 | 102   | 焦点     | 100  | 商品     | 106  |
| 要闻       | 101   | 上市公司 | 103  | 外汇     | 107  |
| 股市直播   | zhibo | 中国公司 | 104  | 债券     | 108  |
|            |       | 全球公司 | 105  | 基金     | 109  |

| 地区筛选        | 代码 | 全球央行      | 代码 | 经济数据      | 代码 |
| --------------- | ---- | ------------- | ---- | ------------- | ---- |
| 地区 - 中国     | 110  | 央行 - 中国   | 118  | 数据 - 中国   | 125  |
| 地区 - 美国     | 111  | 央行 - 美联储 | 119  | 数据 - 美国   | 126  |
| 地区 - 欧元区   | 112  | 央行 - 欧洲   | 120  | 数据 - 欧元区 | 127  |
| 地区 - 英国     | 113  | 央行 - 英国   | 121  | 数据 - 英国   | 128  |
| 地区 - 日本     | 114  | 央行 - 日本   | 122  | 数据 - 日本   | 129  |
| 地区 - 加拿大   | 115  | 央行 - 加拿大 | 123  | 数据 - 加拿大 | 130  |
| 地区 - 澳洲     | 116  | 央行 - 澳洲   | 124  | 数据 - 澳洲   | 131  |
| 地区 - 新兴市场 | 117  |               |      |               |      |

### 查询参数

- \`limit=50\` 限制返回数量（默认 50 条，建议不超过 200）
- \`important_only=1\` 仅返回重要快讯

### 数据范围

- 每次只请求一页，条数由 \`limit\` 控制（默认 50）
- 不翻页，无法按页回溯更早历史
- 建议日常订阅使用默认 50 条即可

### 示例

- \`/eastmoney/kuaixun\` - 7\\*24 全球直播（默认，最近 50 条）
- \`/eastmoney/kuaixun/100\` - 焦点快讯
- \`/eastmoney/kuaixun/103\` - 上市公司快讯
- \`/eastmoney/kuaixun/zhibo\` - 股市直播
- \`/eastmoney/kuaixun/106\` - 商品快讯
- \`/eastmoney/kuaixun/119\` - 美联储相关快讯
- \`/eastmoney/kuaixun/126\` - 美国经济数据
- \`/eastmoney/kuaixun?limit=20\` - 限制 20 条
- \`/eastmoney/kuaixun?limit=100\` - 获取最近 100 条（约 2-3 小时）
- \`/eastmoney/kuaixun?important_only=1\` - 仅重要快讯`,
};

async function handler(ctx): Promise<Data> {
    const category = ctx.req.param('category') ?? '';
    const limit = ctx.req.query('limit') ? Number.parseInt(ctx.req.query('limit')) : 50;
    const importantOnly = ctx.req.query('important_only') === '1';

    const rootUrl = 'https://kuaixun.eastmoney.com';

    const apiUrl = 'https://np-weblist.eastmoney.com/comm/web/getFastNewsList';

    const isZhibo = category === 'zhibo';
    const finalApiUrl = isZhibo ? 'https://np-weblist.eastmoney.com/comm/web/getFastNewsZhibo' : apiUrl;

    const response = await got({
        method: 'get',
        url: finalApiUrl,
        searchParams: {
            client: 'web',
            biz: 'web_724',
            fastColumn: isZhibo ? '' : category || '102',
            sortEnd: '',
            pageSize: limit,
            req_trace: Temporal.Now.instant().epochMilliseconds,
            callback: 'jQuery',
        },
        headers: {
            Referer: rootUrl,
        },
    });

    let data = response.data;

    if (typeof data === 'string') {
        const match = data.match(/jQuery\((.*)\)/);
        if (match) {
            data = JSON.parse(match[1]);
        }
    }

    const list = data?.data?.fastNewsList || [];

    let filteredList = list;
    if (importantOnly) {
        filteredList = list.filter((item) => item.important === 1 || item.importantLevel > 0);
    }

    const allStocks = new Set<string>();
    for (const item of filteredList.slice(0, limit)) {
        if (item.stockList && Array.isArray(item.stockList)) {
            for (const stock of item.stockList) {
                allStocks.add(stock);
            }
        }
    }

    const stockMap: Record<string, any> = {};
    if (allStocks.size > 0) {
        try {
            const stockCodes = [...allStocks].map((s) => `i:${s}`).join(',');
            const stockResponse = await got({
                method: 'get',
                url: 'https://push2.eastmoney.com/api/qt/clist/get',
                searchParams: {
                    fs: stockCodes,
                    fields: 'f1,f2,f3,f4,f12,f13,f14,f29',
                    pz: 100,
                    fltt: 2,
                    invt: 2,
                    pn: 1,
                    po: 1,
                    np: 1,
                    ut: '13697a1cc677c8bfa9a496437bfef419',
                },
            });

            if (stockResponse.data?.data?.diff) {
                for (const stock of stockResponse.data.data.diff) {
                    const key = `${stock.f13}.${stock.f12}`;
                    stockMap[key] = {
                        name: stock.f14,
                        price: stock.f2,
                        change: stock.f3,
                        changeAmount: stock.f4,
                    };
                }
            }
        } catch {
            // ignore
        }
    }

    const items = filteredList.slice(0, limit).map((item) => {
        let title = item.title || '';
        let content = item.summary || item.content || '';
        const id = item.code || item.id || '';

        // Upstream summary is 【title】body: fill a missing title from the brackets, and always strip that prefix from description so it does not duplicate the title.
        const bracketMatch = content.match(/^【([^】]+)】(.*)$/s);
        if (bracketMatch) {
            if (!title) {
                title = bracketMatch[1];
            }
            content = bracketMatch[2].trim();
        }

        if (!title) {
            title = content.slice(0, 50).replaceAll(/<[^>]+>/g, '');
        }

        const timeSource = item.showTime || item.publishTime;
        const pubDate = timeSource ? parseDate(timeSource, 8) : undefined;

        const link = `https://finance.eastmoney.com/a/${id}.html`;

        let description = content;

        if (item.image && item.image.length > 0) {
            const images = item.image.map((img) => `<img src="${img}">`).join('');
            description += `<br><br>${images}`;
        }

        if (item.stockList && item.stockList.length > 0) {
            const sectors: StockItem[] = [];
            const stocks: StockItem[] = [];

            for (const stockCode of item.stockList) {
                const info = stockMap[stockCode];
                if (!info) {
                    continue;
                }
                const [market, code] = stockCode.split('.', 2);
                const si: StockItem = {
                    name: info.name,
                    code,
                    change: info.change,
                };
                if (market === '0' || market === '90') {
                    sectors.push(si);
                } else {
                    stocks.push(si);
                }
            }

            description += renderSectorAndStockCards(sectors, stocks);
        }

        if (item.source) {
            description += `<br><p style="color: #666; font-size: 0.9em;">📰 来源: ${item.source}</p>`;
        }

        const category: string[] = [];

        if (item.important === 1 || item.importantLevel > 0) {
            category.push('重要');
        }

        if (item.stockList && Array.isArray(item.stockList)) {
            for (const stockCode of item.stockList) {
                const info = stockMap[stockCode];
                if (info && info.name) {
                    category.push(info.name);
                }
            }
        }

        if (item.columnName) {
            category.push(item.columnName);
        }

        const result: any = {
            title,
            description,
            link,
            pubDate,
            category: [...new Set(category)],
            guid: id,
            author: item.source || '东方财富网',
        };

        if (item.image && item.image.length > 0) {
            result.image = item.image[0];
            result.enclosure_url = item.image[0];
            result.enclosure_type = 'image/jpeg';
        }

        return result;
    });

    const categoryName = category && Object.hasOwn(categories, category) ? categories[category] : category;
    const titleSuffix = categoryName ? ` - ${categoryName}` : '';

    return {
        title: `东方财富 - 全球财经快讯${titleSuffix}${importantOnly ? ' - 重要' : ''}`,
        link: rootUrl,
        item: items,
        description: `东方财富全球财经快讯${titleSuffix ? ` - ${categoryName}` : ''}${importantOnly ? '（仅重要）' : ''}`,
        language: 'zh-CN',
        author: '东方财富网',
        image: 'https://www.eastmoney.com/favicon.ico',
    };
}
