export const PRICES_API_URL = 'https://apis.fiereu.de/pokemmoprices/v2';

const MAX_IDS_PER_HISTORY_REQUEST = 100;
const HISTORY_BATCH_WINDOW_MS = 10;

export class PricesApiProblem extends Error {
    constructor({ title, status, detail, instance }) {
        super(detail || title);
        this.name = 'PricesApiProblem';
        this.title = title;
        this.status = status;
        this.detail = detail;
        this.instance = instance;
    }
}

const get = async (path, params) => {
    const query = params ? `?${new URLSearchParams(params)}` : '';
    const response = await fetch(`${PRICES_API_URL}${path}${query}`);
    if (response.ok)
        return response.json();
    if (String(response.headers.get('content-type')).startsWith('application/problem+json'))
        throw new PricesApiProblem(await response.json());
    throw new Error(`Prices API answered ${response.status} for ${path}`);
}

export const fetchItems = () => get('/items');

const chunk = (list, size) => {
    const chunks = [];
    for (let start = 0; start < list.length; start += size)
        chunks.push(list.slice(start, start + size));
    return chunks;
}

export const fetchHistories = async (itemIds, range) => {
    const responses = await Promise.all(
        chunk(itemIds, MAX_IDS_PER_HISTORY_REQUEST)
            .map(ids => get('/history', { itemIds: ids.join(','), range }))
    );
    return new Map(responses.flat().map(({ itemId, points = [] }) => [itemId, points]));
}

const pendingBatches = new Map();

export const loadHistory = (itemId, range) => {
    let batch = pendingBatches.get(range);
    if (!batch) {
        const itemIds = new Set();
        const histories = new Promise(resolve => setTimeout(resolve, HISTORY_BATCH_WINDOW_MS))
            .then(() => {
                pendingBatches.delete(range);
                return fetchHistories([...itemIds], range);
            });
        batch = { itemIds, histories };
        pendingBatches.set(range, batch);
    }
    batch.itemIds.add(itemId);
    return batch.histories.then(histories => histories.get(itemId) || []);
}

export const toSeries = (points, metric) => points
    .filter(point => point[metric] !== undefined)
    .map(point => ({ x: Date.parse(point.at), y: point[metric] }));

export const toLegacyItem = ({ itemId, tradable, latest = {} }) => ({
    item_id: itemId,
    tradable,
    price: latest.minPrice,
    listings: latest.listings,
    quantity: latest.quantity,
    last_updated: latest.at,
});
