(function () {
  const { taipeiDate } = window.orderSystem;
  const mealLabels = { lunch: "中午", dinner: "晚上", unspecified: "未指定餐期" };
  const springFestivalDays = {
    "2027-02-05": "除夕",
    "2027-02-06": "初一",
    "2027-02-07": "初二",
    "2027-02-08": "初三",
    "2027-02-09": "初四",
    "2027-02-10": "初五",
    "2027-02-11": "初六",
    "2027-02-12": "初七",
    "2027-02-13": "初八"
  };

  function orderDate(order) {
    return order.order_date || taipeiDate(order.created_at);
  }

  function displayOrderDate(date) {
    const festival = springFestivalDays[date];
    return festival ? `${date}(${festival})` : date;
  }

  function mealKey(order) {
    return order.meal_period === "lunch" || order.meal_period === "dinner"
      ? order.meal_period : "unspecified";
  }

  function mealLabel(order) {
    return mealLabels[mealKey(order)];
  }

  function orderPackageCount(order) {
    return order.package_price ? Number(order.package_count ?? 1) : 0;
  }

  function emptyTotals() {
    return { orders: 0, items: 0, package6000: 0, package7000: 0, noPackage: 0, dishes: new Map() };
  }

  function addOrder(totals, order) {
    totals.orders += 1;
    totals.items += Number(order.total);

    const price = Number(order.package_price);
    const group = price === 6000 ? "package6000" : price === 7000 ? "package7000" : "noPackage";
    totals[group] += group === "noPackage" ? 1 : orderPackageCount(order);

    for (const item of order.order_items || []) {
      let dish = totals.dishes.get(item.product_name);
      if (!dish) {
        dish = { total: 0, noPackage: 0, package6000: 0, package7000: 0 };
        totals.dishes.set(item.product_name, dish);
      }
      const quantity = Number(item.quantity);
      dish.total += quantity;
      dish[group] += quantity;
    }
  }

  function summarizeOrders(orders) {
    const total = emptyTotals();
    const mealCounts = { lunch: 0, dinner: 0, unspecified: 0 };
    const byDate = new Map();
    for (const order of orders) {
      const date = orderDate(order);
      if (!byDate.has(date)) {
        const meals = Object.fromEntries(Object.keys(mealLabels).map(key => [key, emptyTotals()]));
        byDate.set(date, { date, ...emptyTotals(), meals });
      }
      const day = byDate.get(date);
      const period = mealKey(order);
      mealCounts[period] += 1;
      addOrder(total, order);
      addOrder(day, order);
      addOrder(day.meals[period], order);
    }
    const days = [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date));
    return { total, days, mealCounts };
  }

  function dailyDishMatrix(days) {
    const dishNames = new Set(days.flatMap(day => [...day.dishes.keys()]));
    const columns = [...dishNames].sort((a, b) => a.localeCompare(b, "zh-TW"));
    const rows = [];
    const categories = [
      ["total", "全部合計"],
      ["noPackage", "未指定套餐"],
      ["package6000", "6,000 元套餐"],
      ["package7000", "7,000 元套餐"]
    ];
    for (const day of days) {
      const periods = [["全天", day], [mealLabels.lunch, day.meals.lunch], [mealLabels.dinner, day.meals.dinner]];
      if (day.meals.unspecified.orders) periods.push([mealLabels.unspecified, day.meals.unspecified]);
      for (const [period, totals] of periods) {
        for (const [key, category] of categories) {
          if (!totals.orders && key !== "total") continue;
          rows.push({
            date: day.date, period, category, isTotal: key === "total",
            values: columns.map(name => totals.dishes.get(name)?.[key] || 0)
          });
        }
      }
    }
    return { columns, rows };
  }

  window.orderReport = { orderDate, displayOrderDate, mealLabel, orderPackageCount, summarizeOrders, dailyDishMatrix };
})();
