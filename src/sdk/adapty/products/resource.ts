import { assertValid } from '../../core/validation.js';

import { toCreateRequest, validateCreateProduct } from './create.js';
import { toPushRequest, validatePushProduct } from './push.js';
import { toUpdateRequest, validateUpdateProduct } from './update.js';

import type { CreateProductInput } from './create.js';
import type { Product } from './model.js';
import type { PushProductInput } from './push.js';
import type { StoreProduct, StoreProductList } from './store-products.js';
import type { Http } from '../../core/http/index.js';
import type { Deletion } from '../deletion.js';
import type { UpdateProductInput } from './update.js';

/** The reads and writes of one product. The list is still in the pre-sdk stack. */
export const products = (http: Http) => ({
    create: async (appId: string, input: CreateProductInput): Promise<Product> => {
        assertValid(validateCreateProduct(input));

        return http.post<Product>(`/apps/${appId}/products`, toCreateRequest(input));
    },

    /** In Adapty only: the product in the store stays. */
    delete: (appId: string, productId: string) => http.delete<Deletion>(`/apps/${appId}/products/${productId}`),

    get: (appId: string, productId: string) => http.get<Product>(`/apps/${appId}/products/${productId}`),

    /** The store call runs inside the request, and the answer is the product with its store status. */
    push: async (appId: string, productId: string, input: PushProductInput): Promise<Product> => {
        assertValid(validatePushProduct(input));

        return http.post<Product>(`/apps/${appId}/products/${productId}/push/${input.store}`, toPushRequest(input));
    },

    /**
     * The store products of one product, as the dashboard reads and writes them. The server owns every rule: the body
     * goes out as given and the answer comes back as the server sends it. The writes are not retried.
     */
    storeProducts: {
        /** Only the link in Adapty goes: the product in the store stays. */
        delete: (appId: string, productId: string, storeProductId: string) =>
            http.delete<Deletion>(`/apps/${appId}/products/${productId}/store-products/${storeProductId}`),

        list: (appId: string, productId: string) =>
            http.get<StoreProductList>(`/apps/${appId}/products/${productId}/store-products`),

        /**
         * Adds the store product of a store, or replaces the one there when its IDs differ. With the same IDs the
         * server rewrites the stored one from the body.
         */
        upsert: (appId: string, productId: string, body: Record<string, unknown>) =>
            http.post<StoreProduct>(`/apps/${appId}/products/${productId}/store-products`, body),
    },

    /** The server takes the whole product, so this reads the stored one and sends it back merged. */
    update: async (appId: string, productId: string, input: UpdateProductInput): Promise<Product> => {
        assertValid(validateUpdateProduct(input));

        const stored = await http.get<Product>(`/apps/${appId}/products/${productId}`);

        return http.put<Product>(`/apps/${appId}/products/${productId}`, toUpdateRequest(stored, input));
    },
});

export type ProductsApi = ReturnType<typeof products>;
