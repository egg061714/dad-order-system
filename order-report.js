(function () {
  const { taipeiDate } = window.orderSystem;

  function orderDate(order) {
    return order.order_date || taipeiDate(order.created_at);
  }

  function emptyTotals() {
    return { orders: 0, items: 0, package6000: 0, package7000: 0, noPackage: 0, dishes: new Map() };
  }

  function addOrder(totals, order) {
    totals.orders += 1;
    totals.items += Number(order.total);

    const price = Number(order.package_price);
    if (price === 6000) totals.package6000 += 1;
    else if (price === 7000) totals.package7000 += 1;
    else totals.noPackage += 1;

    for (const item of order.order_items || []) {
      const quantity = totals.dishes.get(item.product_name) || 0;
      totals.dishes.set(item.product_name, quantity + Number(item.quantity));
    }
  }

  function summarizeOrders(orders) {
    const total = emptyTotals();
    const byDate = new Map();
    for (const order of orders) {
      const date = orderDate(order);
      if (!byDate.has(date)) byDate.set(date, { date, ...emptyTotals() });
      addOrder(total, order);
      addOrder(byDate.get(date), order);
    }
    const days = [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date));
    return { total, days };
  }

  window.orderReport = { orderDate, summarizeOrders };
})();
