import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { store } from "@/app/store";
import ProcurementPage from "./ProcurementPage";

function renderProcurementPage() {
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={["/procurement/receipts"]}>
        <ProcurementPage />
      </MemoryRouter>
    </Provider>,
  );
}

describe("ProcurementPage (Task 12 — Phiếu nhập nguyên liệu)", () => {
  it("hiển thị danh sách phiếu nhập, phân biệt trạng thái draft và posted", async () => {
    renderProcurementPage();

    expect(await screen.findByText("PN-20261226-0001")).toBeInTheDocument();
    expect(screen.getByText("Công ty TNHH Minh Phát")).toBeInTheDocument();
    expect(screen.getByText("PN-20261224-0009")).toBeInTheDocument();
    expect(screen.getByText("Bao bì An Khang")).toBeInTheDocument();

    // Chỉ có 1 phiếu draft -> chỉ có đúng 1 nút Sửa bản nháp và 1 nút Xóa phiếu nháp trong bảng
    expect(screen.getAllByTitle("Sửa bản nháp")).toHaveLength(1);
    expect(screen.getAllByTitle("Xóa phiếu nháp")).toHaveLength(1);
  });

  it("lọc danh sách phiếu nhập theo trạng thái", async () => {
    renderProcurementPage();

    expect(await screen.findByText("PN-20261226-0001")).toBeInTheDocument();

    const statusSelect = screen.getByLabelText("Lọc theo trạng thái");
    await userEvent.selectOptions(statusSelect, "posted");

    await waitFor(() => {
      expect(screen.queryByText("PN-20261226-0001")).not.toBeInTheDocument();
    });
    expect(screen.getByText("PN-20261224-0009")).toBeInTheDocument();
  });

  it("chặn chọn trùng nguyên liệu khi tạo phiếu nhập mới", async () => {
    renderProcurementPage();

    expect(await screen.findByText("PN-20261226-0001")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Tạo phiếu nhập/i }));
    const dialog = await screen.findByRole("dialog");

    await userEvent.type(within(dialog).getByLabelText(/Nhà cung cấp \*/i), "NCC Kiểm Thử");

    // Thêm dòng thứ 2 rồi chọn trùng mặt hàng với dòng 1
    await userEvent.click(within(dialog).getByRole("button", { name: /Thêm dòng/i }));
    const itemSelects = within(dialog).getAllByLabelText(/Nguyên liệu \/ Bao bì \*/i);
    expect(itemSelects).toHaveLength(2);
    const firstItemId = (itemSelects[0] as HTMLSelectElement).value;
    await userEvent.selectOptions(itemSelects[1], firstItemId);

    const qtyInputs = within(dialog).getAllByLabelText(/Số lượng \*/i);
    const priceInputs = within(dialog).getAllByLabelText(/Đơn giá/i);
    await userEvent.type(qtyInputs[0], "5");
    await userEvent.type(priceInputs[0], "25000");
    await userEvent.type(qtyInputs[1], "2");
    await userEvent.type(priceInputs[1], "25000");

    await userEvent.click(within(dialog).getByRole("button", { name: /Tạo phiếu nháp/i }));

    expect(
      await within(dialog).findByText(
        /Mỗi nguyên liệu chỉ được xuất hiện 1 lần trong cùng phiếu nhập/i,
      ),
    ).toBeInTheDocument();
  });

  it("tạo phiếu nhập mới thành công và hiển thị trong bảng", async () => {
    renderProcurementPage();

    expect(await screen.findByText("PN-20261226-0001")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Tạo phiếu nhập/i }));
    const dialog = await screen.findByRole("dialog");

    const docInput = within(dialog).getByLabelText(/Số chứng từ \*/i);
    await userEvent.clear(docInput);
    await userEvent.type(docInput, "PN-20261226-TEST");

    await userEvent.type(
      within(dialog).getByLabelText(/Nhà cung cấp \*/i),
      "Công ty Bơ Sữa Việt",
    );

    const qtyInput = within(dialog).getByLabelText(/Số lượng \*/i);
    const priceInput = within(dialog).getByLabelText(/Đơn giá/i);
    await userEvent.type(qtyInput, "4");
    await userEvent.type(priceInput, "50000");

    await userEvent.click(within(dialog).getByRole("button", { name: /Tạo phiếu nháp/i }));

    expect(await screen.findByText("PN-20261226-TEST")).toBeInTheDocument();
    expect(screen.getByText("Công ty Bơ Sữa Việt")).toBeInTheDocument();
  });

  it("mở drawer chi tiết, sửa phiếu nháp và xóa phiếu nháp", async () => {
    renderProcurementPage();

    const docBtn = await screen.findByRole("button", { name: "PN-20261226-0001" });
    await userEvent.click(docBtn);

    const drawerTitle = await screen.findByText(/Chi tiết phiếu nhập · PN-20261226-0001/i);
    const drawer = drawerTitle.closest("aside")!;
    expect(within(drawer).getByText("Bột mì số 13 Meizan")).toBeInTheDocument();
    expect(within(drawer).getByText("×25")).toBeInTheDocument();

    // Sửa bản nháp từ drawer
    await userEvent.click(within(drawer).getByRole("button", { name: /Sửa bản nháp/i }));
    const editDialog = await screen.findByRole("dialog");
    const supplierInput = within(editDialog).getByLabelText(/Nhà cung cấp \*/i);
    await userEvent.clear(supplierInput);
    await userEvent.type(supplierInput, "Công ty Minh Phát Updated");

    await userEvent.click(within(editDialog).getByRole("button", { name: /Lưu thay đổi nháp/i }));

    expect(await screen.findByText("Công ty Minh Phát Updated")).toBeInTheDocument();

    // Xóa phiếu nháp
    await userEvent.click(screen.getByTitle("Xóa phiếu nháp"));
    const confirmDialog = await screen.findByRole("dialog");
    await userEvent.click(within(confirmDialog).getByRole("button", { name: /Xác nhận xóa/i }));

    await waitFor(() => {
      expect(screen.queryByText("PN-20261226-0001")).not.toBeInTheDocument();
    });
  });
});
