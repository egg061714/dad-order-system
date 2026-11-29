(function () {
  const { orderDate, mealLabel, orderPackageCount, dailyDishMatrix } = window.orderReport;
  const workbookLibraryUrl = "https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js";
  const workbookLibraryIntegrity = "sha384-Pqp51FUN2/qzfxZxBCtF0stpc9ONI6MYZpVqmo8m20SoaQCzf+arZvACkLkirlPz";

  function loadWorkbookLibrary() {
    if (window.ExcelJS?.Workbook) return Promise.resolve(window.ExcelJS);
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = workbookLibraryUrl;
      script.integrity = workbookLibraryIntegrity;
      script.crossOrigin = "anonymous";
      script.onload = () => {
        if (window.ExcelJS?.Workbook) resolve(window.ExcelJS);
        else reject(new Error("Excel 匯出工具無法載入。"));
      };
      script.onerror = () => {
        script.remove();
        reject(new Error("Excel 匯出工具無法載入，請稍後再試。"));
      };
      document.head.appendChild(script);
    });
  }

  function excelDate(date) {
    return new Date(`${date}T00:00:00Z`);
  }

  function addSheet(workbook, name, columns, rows, freezeHeader = false, frozenColumns = 0) {
    const views = [{
      showGridLines: false,
      ...(freezeHeader ? { state: "frozen", ySplit: 1, xSplit: frozenColumns } : {})
    }];
    const sheet = workbook.addWorksheet(name, { views });
    sheet.columns = columns.map(([header, width, numFmt, wrapText]) => ({
      header, width, style: { numFmt, alignment: { vertical: "middle", wrapText } }
    }));
    sheet.addRows(rows);
    const header = sheet.getRow(1);
    header.height = 24;
    header.eachCell(cell => {
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF164E63" } };
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    });
    return sheet;
  }

  function buildWorkbook(ExcelJS, orders, report) {
    const workbook = new ExcelJS.Workbook();
    const countFormat = "#,##0";
    const totalsRow = (label, totals, mealCounts) => [
      label, totals.orders, totals.items, mealCounts.lunch, mealCounts.dinner, mealCounts.unspecified,
      totals.package6000, totals.package7000, totals.noPackage
    ];
    const summary = addSheet(workbook, "總計與每日", [
      ["訂購日期", 16, "yyyy-mm-dd"],
      ["訂單筆數", 14, countFormat],
      ["菜色總份數", 16, countFormat],
      ["中午（筆）", 14, countFormat],
      ["晚上（筆）", 14, countFormat],
      ["未指定餐期（筆）", 22, countFormat],
      ["6,000 元套餐（套）", 22, countFormat],
      ["7,000 元套餐（套）", 22, countFormat],
      ["未指定套餐（筆）", 21, countFormat]
    ], [
      totalsRow("全部合計", report.total, report.mealCounts),
      ...report.days.map(day => totalsRow(excelDate(day.date), day, {
        lunch: day.meals.lunch.orders,
        dinner: day.meals.dinner.orders,
        unspecified: day.meals.unspecified.orders
      }))
    ]);
    summary.getRow(2).eachCell(cell => {
      cell.font = { bold: true };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE0F2FE" } };
    });

    const matrix = dailyDishMatrix(report.days);
    const dishes = addSheet(workbook, "每日菜色", [
      ["訂購日期", 16, "yyyy-mm-dd"],
      ["餐期", 16],
      ["套餐", 20],
      ...matrix.columns.map(name => [name, Math.max(12, Math.min(42, name.length * 2 + 3)), countFormat])
    ], matrix.rows.map(row => [
      excelDate(row.date), row.period, row.category, ...row.values
    ]), true, 3);
    const maxDishNameLength = matrix.columns.reduce((max, name) => Math.max(max, name.length), 0);
    dishes.getRow(1).height = Math.max(24, Math.ceil(maxDishNameLength / 19) * 15);
    matrix.rows.forEach((row, index) => {
      if (!row.isTotal) return;
      dishes.getRow(index + 2).eachCell(cell => {
        cell.font = { bold: true };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
      });
    });
    dishes.autoFilter = { from: "A1", to: { row: dishes.rowCount, column: dishes.columnCount } };

    const detail = addSheet(workbook, "訂單明細", [
      ["訂購日期", 16, "yyyy-mm-dd"],
      ["餐期", 16],
      ["訂購人", 22],
      ["電話", 18, "@"],
      ["地址", 44, "@", true],
      ["套餐價位（元）", 19, countFormat],
      ["套餐套數", 14, countFormat],
      ["套餐微調", 14],
      ["總份數", 12, countFormat],
      ["菜色與份數", 58, "@", true]
    ], orders.map(order => [
      excelDate(orderDate(order)), mealLabel(order), String(order.customer_name ?? ""), String(order.customer_phone ?? ""),
      order.customer_address ? String(order.customer_address) : null,
      order.package_price ? Number(order.package_price) : null,
      orderPackageCount(order) || null,
      order.package_price ? (order.package_customized ? "是" : "否") : null,
      Number(order.total),
      (order.order_items || []).map(item => `${item.product_name} × ${item.quantity}`).join("、")
    ]), true);
    detail.autoFilter = `A1:J${detail.rowCount}`;
    return workbook;
  }

  async function downloadWorkbook(orders, report) {
    const ExcelJS = await loadWorkbookLibrary();
    const workbook = buildWorkbook(ExcelJS, orders, report);
    const bytes = await workbook.xlsx.writeBuffer();
    const blob = new Blob([bytes], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `訂單統計-${window.orderSystem.taipeiDate()}.xlsx`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  window.orderExport = { buildWorkbook, downloadWorkbook };
})();
