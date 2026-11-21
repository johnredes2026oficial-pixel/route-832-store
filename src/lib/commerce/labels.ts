export const PAYMENT_METHODS = [
  "Pix",
  "Dinheiro",
  "Cartão de crédito",
  "Cartão de débito",
  "Boleto",
  "Transferência",
  "A prazo",
  "Outro",
] as const;

export const EXPENSE_CATEGORIES = [
  { id: "embalagem", label: "Embalagens" },
  { id: "taxa", label: "Taxas" },
  { id: "frete", label: "Frete operacional" },
  { id: "operacional", label: "Custo operacional" },
  { id: "marketing", label: "Marketing" },
  { id: "outro", label: "Outros" },
] as const;

export const PURCHASE_STATUS: Record<string, string> = {
  planned: "Planejada",
  purchased: "Em trânsito",
  partial: "Parcial",
  received: "Aguardando conferência",
  checked: "Conferida",
  cancelled: "Cancelada",
};

export const MOVEMENT_LABEL: Record<string, string> = {
  purchase_planned: "Compra planejada",
  purchase_transit: "Compra em trânsito",
  receive: "Recebimento",
  check_in: "Conferência",
  defective: "Defeito",
  reserve: "Reserva",
  unreserve: "Reserva cancelada",
  sale: "Venda",
  sale_cancel: "Venda cancelada",
  return_available: "Devolução ao estoque",
  return_defective: "Devolução com defeito",
  purchase_cancel: "Compra cancelada",
};
