import { config } from '@/config';
import NotFoundError from '@/errors/types/not-found';
import type { Route } from '@/types';
import { ViewType } from '@/types';
import cache from '@/utils/cache';
import got from '@/utils/got';
import { parseDate } from '@/utils/time';

export const route: Route = {
    path: '/topic/:id',
    categories: ['finance'],
    view: ViewType.Articles,
    example: '/jin10/topic/397',
    parameters: { id: '主题 id，来自 xnews.jin10.com/topic/:id' },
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
            source: ['xnews.jin10.com/topic/:id'],
        },
    ],
    name: '主题文章',
    maintainers: ['miles170'],
    handler,
    url: 'jin10.com/',
};

async function handler(ctx) {
    const id = ctx.req.param('id');
    const data = await cache.tryGet(
        `jin10:topic:${id}`,
        async () => {
            const { data: response } = await got(`https://reference-api.jin10.com/topic/getById?id=${id}`, {
                headers: {
                    'x-app-id': 'g93rhHb9DcDptyPb',
                    'x-version': '1.0.1',
                },
            });
            if (!Array.isArray(response.data?.list)) {
                throw new NotFoundError(`Jin10 topic ${id} is unavailable: ${response.message || 'the source returned no article list'}`);
            }
            return response.data;
        },
        config.cache.routeExpire,
        false
    );

    const items = data.list.map((item) => ({
        title: item.title,
        description: (item.data?.content ?? item.introduction ?? '').replace(/^【[^】]+】/, ''),
        author: item.author?.nick,
        pubDate: parseDate(item.display_datetime, 8),
        link: `https://xnews.jin10.com/details/${item.id}`,
    }));

    return {
        title: data.title,
        link: `https://xnews.jin10.com/topic/${id}`,
        description: data.introduction,
        item: items,
    };
}
