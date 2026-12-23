import axios from 'axios';
import apiItems from '../data/apiItems.json';
import { getItemInfo, getItemName, getItemDescription } from '../utils/items';
import { fetchItems, loadHistory, toLegacyItem, toSeries } from './pricesApi';

const HISTORY_TTL_MS = 180000;

const cache = {
    getAllItems: [],
    getAllItemsDesc: [],
    getNewestItems: [],
    history: {}
};

const loadCachedHistory = (itemId, range) => {
    const key = `${itemId}:${range}`;
    const cached = cache.history[key];
    if (cached && Date.now() - cached.loadedAt < HISTORY_TTL_MS)
        return cached.points;

    const points = loadHistory(itemId, range);
    cache.history[key] = { points, loadedAt: Date.now() };
    points.catch(() => delete cache.history[key]);
    return points;
}

const loadPriceSeries = async (itemId, range, metric, source) => {
    try {
        const points = await loadCachedHistory(itemId, range);
        source?.token?.throwIfRequested();
        return toSeries(points, metric);
    } catch (error) {
        if (error.code === "ERR_CANCELED")
            return error;

        console.log(error);
        return [];
    }
}

export const prices = {
    cancelToken: axios.CancelToken,
    format: price => new Intl.NumberFormat('en-US').format(price),
    calculateSellGain: price => {
        if (price < 1000)
            return price - 100;

        if (price > 500000)
            return price - 25000

        return price * 0.95;
    },

    transformNewApiItem: function (newApiItem) {
        const itemName = getItemName(newApiItem.item_id);
        const itemDescription = getItemDescription(newApiItem.item_id);

        return {
            i: newApiItem.item_id,
            item_id: newApiItem.item_id,
            tradable: newApiItem.tradable,
            price: newApiItem.price,
            p: newApiItem.price,
            listings: newApiItem.listings,
            quantity: newApiItem.quantity,
            q: newApiItem.quantity,
            last_updated: newApiItem.last_updated,
            n: itemName,
            d: itemDescription,
            min_price: newApiItem.price,
            max_price: newApiItem.price
        };
    },

    getAllItems: async function () {
        try {
            const data = await fetchItems();

            const transformedData = data.map(item => prices.transformNewApiItem(toLegacyItem(item)));

            cache.getAllItems = transformedData;
            return transformedData;
        } catch (error) {
            console.log(error);
            return [];
        }
    },

    getAllItemsDesc: async function () {
        try {
            if (cache.getAllItemsDesc.length)
                return cache.getAllItemsDesc;

            const data = await fetchItems();
            const transformedData = data.map(item => prices.transformNewApiItem(toLegacyItem(item)));

            cache.getAllItemsDesc = transformedData;
            return transformedData;
        } catch (error) {
            console.log(error);
            return [];
        }
    },

    getNewestItems: async function () {
        const data = await prices.getAllItems();
        if (!data.length)
            return [];

        const first20ApiIDs = apiItems.slice(0, 20).map(item => item.apiID);

        const filtered = data.filter(item => first20ApiIDs.includes(item.i));

        const response = filtered.map(item => {
            const apiItem = apiItems.find(api => api.apiID === item.i);

            return {
                ...item,
                ...(apiItem && getItemInfo(apiItem.id))
            };
        });

        cache.getNewestItems = response;
        return response;
    },


    getItem: function (itemId, source = false) {
        return loadPriceSeries(itemId, 'all', 'minPrice', source);
    },

    getItemConstraint: function (itemId, constraintDays, source = false) {
        return loadPriceSeries(itemId, `${constraintDays}d`, 'minPrice', source);
    },

    getItemQuantity: function (itemId, source = false) {
        return loadPriceSeries(itemId, 'all', 'quantity', source);
    }
}
