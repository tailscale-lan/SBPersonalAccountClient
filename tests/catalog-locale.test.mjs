import test from "node:test";
import assert from "node:assert/strict";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { localizeCatalogItem } from "../src/i18n/catalog.ts";

test("a change during a request keeps the cache canonical on switching back", async () => {
  const client = new QueryClient();
  const data = Object.freeze({
    id: 8, name: "Original", price: "2.00", description: "Default",
    translations: { en: { name: "Month" }, zh: { name: "月" } },
  });
  const queryKey = ["catalog-service", "8"];
  const { promise, resolve } = Promise.withResolvers();
  const options = locale => ({
    queryKey, queryFn: () => promise, staleTime: Infinity,
    select: item => localizeCatalogItem(item, locale),
  });
  const observer = new QueryObserver(client, options("en"));
  const unsubscribe = observer.subscribe(() => {});
  try {
    observer.setOptions(options("zh-CN"));
    resolve(data);
    await client.fetchQuery(options("zh-CN"));
    assert.equal(observer.getCurrentResult().data.name, "月");
    observer.setOptions(options("en"));
    const item = observer.getCurrentResult().data;
    assert.equal(item.name, "Month");
    assert.equal(item.description, "Default");
    assert.equal(item.price, "2.00");
    assert.equal(client.getQueryData(queryKey).name, "Original");
  } finally {
    unsubscribe();
    client.clear();
  }
});
