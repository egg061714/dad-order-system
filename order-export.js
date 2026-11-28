(function () {
  const { orderDate } = window.orderReport;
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

  function addSheet(workbook, name, columns, rows, freezeHeader = false) {
    const views = [{ showGridLines: false, ...(freezeHeader ? { state: "frozen", ySplit: 1 } : {}) }];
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
      cell.alignment = { horizontal: "center", vertical: "middle" };
    });
    return sheet;
  }

  function buildWorkbook(ExcelJS, orders, report) {
    const workbook = new ExcelJS.Workbook();
    const countFormat = "#,##0";
    const totalsRow = (label, totals) => [
      label, totals.orders, totals.items, totals.package6000, totals.package7000, totals.noPackage
    ];
    const summary = addSheet(workbook, "總計與每日", [
      ["訂購日期", 16, "yyyy-mm-dd"],
      ["訂單筆數", 14, countFormat],
      ["菜色總份數", 16, countFormat],
      ["6,000 元套餐（筆）", 22, countFormat],
      ["7,000 元套餐（筆）", 22, countFormat],
      ["未指定套餐（筆）", 21, countFormat]
    ], [
      totalsRow("全部合計", report.total),
      ...report.days.map(day => totalsRow(excelDate(day.date), day))
    ]);
    summary.getRow(2).eachCell(cell => {
      cell.font = { bold: true };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE0F2FE" } };
    });

    const detail = addSheet(workbook, "訂單明細", [
      ["訂購日期", 16, "yyyy-mm-dd"],
      ["訂購人", 22],
      ["電話", 18, "@"],
      ["地址", 44, "@", true],
      ["套餐價位（元）", 19, countFormat],
      ["套餐微調", 14],
      ["總份數", 12, countFormat],
      ["菜色與份數", 58, "@", true]
    ], orders.map(order => [
      excelDate(orderDate(order)), String(order.customer_name ?? ""), String(order.customer_phone ?? ""),
      order.customer_address ? String(order.customer_address) : null,
      order.package_price ? Number(order.package_price) : null,
      order.package_price ? (order.package_customized ? "是" : "否") : null,
      Number(order.total),
      (order.order_items || []).map(item => `${item.product_name} × ${item.quantity}`).join("、")
    ]), true);
    detail.autoFilter = `A1:H${detail.rowCount}`;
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
