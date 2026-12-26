import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { store } from "@/app/store";
import RecipesPage from "./RecipesPage";

function renderRecipesPage(initialPath = "/recipes") {
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[initialPath]}>
        <RecipesPage />
      </MemoryRouter>
    </Provider>,
  );
}

describe("RecipesPage (Mục 011 — Recipe & Version bất biến)", () => {
  it("hiển thị danh sách công thức, phiên bản đang hiệu lực và số lượng phiên bản", async () => {
    renderRecipesPage();

    expect(await screen.findByText("Công thức Bánh mì hoa cúc bơ Pháp")).toBeInTheDocument();
    expect(screen.getByText(/3 phiên bản/)).toBeInTheDocument();
    expect(screen.getByText("v2")).toBeInTheDocument();
    expect(screen.getByText("Bánh mì hoa cúc")).toBeInTheDocument();
  });

  it("chặn chọn trùng nguyên liệu khi tạo công thức mới", async () => {
    renderRecipesPage();

    expect(await screen.findByText("Công thức Bánh mì hoa cúc bơ Pháp")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Tạo công thức/i }));

    expect(await screen.findByText("Tạo công thức sản xuất mới")).toBeInTheDocument();

    const nameInput = screen.getByLabelText(/Tên công thức \*/i);
    await userEvent.type(nameInput, "Công thức Bánh quy test");

    // Thêm thành phần thứ 2 và chọn trùng nguyên liệu với thành phần thứ 1
    await userEvent.click(screen.getByRole("button", { name: /Thêm nguyên liệu/i }));

    const materialSelects = screen.getAllByLabelText(/Nguyên liệu \/ Bao bì \*/i);
    expect(materialSelects).toHaveLength(2);
    const firstMaterialId = (materialSelects[0] as HTMLSelectElement).value;
    await userEvent.selectOptions(materialSelects[1], firstMaterialId);

    const qtyInputs = screen.getAllByLabelText(/Định lượng \*/i);
    await userEvent.type(qtyInputs[0], "2");
    await userEvent.type(qtyInputs[1], "1");

    const dialog = screen.getByRole("dialog");
    const submitBtn = within(dialog).getByRole("button", { name: /^Tạo công thức$/i });
    await userEvent.click(submitBtn);

    expect(
      await screen.findByText(/Mỗi nguyên liệu chỉ được xuất hiện 1 lần trong cùng phiên bản/i),
    ).toBeInTheDocument();
  });

  it("mở drawer chi tiết: bản published bất biến, bản draft sửa được và nhân bản tạo version mới", async () => {
    renderRecipesPage();

    const recipeBtn = await screen.findByRole("button", {
      name: "Công thức Bánh mì hoa cúc bơ Pháp",
    });
    await userEvent.click(recipeBtn);

    const drawerHeading = await screen.findByText(
      /Chi tiết công thức: Công thức Bánh mì hoa cúc bơ Pháp/i,
    );
    const drawer = drawerHeading.closest("aside")!;

    // Có 3 phiên bản: v3 (draft), v2 (published), v1 (retired)
    expect(within(drawer).getByText("v3")).toBeInTheDocument();
    expect(within(drawer).getByText("v2")).toBeInTheDocument();
    expect(within(drawer).getByText("v1")).toBeInTheDocument();

    // Chỉ có đúng 1 nút Sửa bản nháp (thuộc v3 draft), bản v2 published & v1 retired không sửa trực tiếp được
    expect(within(drawer).getAllByRole("button", { name: /Sửa bản nháp/i })).toHaveLength(1);
    expect(within(drawer).getAllByText(/Bất biến/i).length).toBeGreaterThanOrEqual(2);

    // Nhân bản từ v2 (published) -> tạo ra v4 (draft)
    const cloneButtons = within(drawer).getAllByRole("button", {
      name: /Nhân bản thành nháp/i,
    });
    await userEvent.click(cloneButtons[0]);

    await waitFor(() => {
      expect(within(drawer).getByText("v4")).toBeInTheDocument();
    });
  });

  it("mở modal so sánh 2 phiên bản và hiển thị bảng diff nguyên liệu", async () => {
    renderRecipesPage();

    const recipeBtn = await screen.findByRole("button", {
      name: "Công thức Bánh mì hoa cúc bơ Pháp",
    });
    await userEvent.click(recipeBtn);

    const compareBtn = await screen.findByRole("button", { name: /So sánh phiên bản/i });
    await userEvent.click(compareBtn);

    expect(
      await screen.findByText(/So sánh phiên bản — Công thức Bánh mì hoa cúc bơ Pháp/i),
    ).toBeInTheDocument();

    // v1 vs v3: bột mì thay đổi, hộp bánh (có ở v2 chứ không ở v1 và v3), bơ thay đổi định lượng/hao hụt
    expect(screen.getAllByText("Thay đổi").length).toBeGreaterThanOrEqual(1);
  });

  it("tra cứu phiên bản hiệu lực theo thời điểm (as_of) trong drawer chi tiết", async () => {
    renderRecipesPage();

    const recipeBtn = await screen.findByRole("button", {
      name: "Công thức Bánh mì hoa cúc bơ Pháp",
    });
    await userEvent.click(recipeBtn);

    const lookupBtn = await screen.findByRole("button", { name: /Tra cứu hiệu lực/i });
    await userEvent.click(lookupBtn);

    expect(await screen.findByText(/Phiên bản hiệu lực:/i)).toBeInTheDocument();
  });
});
