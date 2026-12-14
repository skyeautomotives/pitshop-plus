import type { CustomerFields, FieldErrors } from "../lib/customer";
import { t } from "../i18n";
import { Field, fieldProps } from "./fields";
import PreviousCustomer from "./PreviousCustomer";
import MicButton, { WithMic } from "./MicButton";
import { spokenName, spokenPhone, spokenReg, spokenText } from "../lib/voiceBill";

/**
 * Vehicle number, customer name, phone and address, for use inside a `.grid`.
 * The vehicle comes first so a returning customer's details can be filled in.
 */
export default function CustomerInputs({
  value,
  errors,
  onChange,
  hideVehicle = false,
}: {
  value: CustomerFields;
  errors: FieldErrors;
  onChange: (patch: Partial<CustomerFields>) => void;
  /** For a direct sale, which has no vehicle. */
  hideVehicle?: boolean;
}) {
  return (
    <>
      {!hideVehicle && (
        <Field fieldKey="vehicleReg" label={t("customer.vehicleReg")} required error={errors.vehicleReg}>
          <WithMic mic={<MicButton label={t("customer.vehicleReg")} onHeard={(h) => onChange({ vehicleReg: spokenReg(h) })} />}>
            <input
              {...fieldProps("vehicleReg", errors.vehicleReg)}
              type="text"
              className="uppercase"
              autoComplete="off"
              autoCapitalize="characters"
              placeholder="KA 01 AB 1234"
              value={value.vehicleReg}
              onChange={(e) => onChange({ vehicleReg: e.target.value })}
            />
          </WithMic>
        </Field>
      )}
      <Field fieldKey="customerName" label={t("customer.name")} required error={errors.customerName}>
        <WithMic mic={<MicButton label={t("customer.name")} onHeard={(h) => onChange({ customerName: spokenName(h) })} />}>
          <input
            {...fieldProps("customerName", errors.customerName)}
            type="text"
            autoComplete="off"
            autoCapitalize="words"
            value={value.customerName}
            onChange={(e) => onChange({ customerName: e.target.value })}
          />
        </WithMic>
      </Field>
      {!hideVehicle && (
        <div className="span-2">
          <PreviousCustomer fields={value} onUse={onChange} />
        </div>
      )}
      <Field fieldKey="phone" label={t("customer.phone")} error={errors.phone}>
        <WithMic mic={<MicButton label={t("customer.phone")} onHeard={(h) => onChange({ phone: spokenPhone(h) })} />}>
          <input
            {...fieldProps("phone", errors.phone)}
            type="tel"
            inputMode="tel"
            autoComplete="off"
            placeholder="98765 43210"
            value={value.phone}
            onChange={(e) => onChange({ phone: e.target.value })}
          />
        </WithMic>
      </Field>
      <Field fieldKey="address" label={t("customer.address")} error={errors.address}>
        <WithMic mic={<MicButton label={t("customer.address")} onHeard={(h) => onChange({ address: spokenText(h) })} />}>
          <textarea
            {...fieldProps("address", errors.address)}
            rows={1}
            value={value.address}
            onChange={(e) => onChange({ address: e.target.value })}
          />
        </WithMic>
      </Field>
    </>
  );
}
