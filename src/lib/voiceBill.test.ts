import { describe, expect, it } from "vitest";
import {
  matchKnownItem,
  parseVoiceBill,
  parseVoiceComplaint,
  soundKey,
  spokenItem,
  spokenName,
  spokenNumber,
  spokenPhone,
  spokenReg,
  spokenText,
} from "./voiceBill";

const items = (text: string) =>
  parseVoiceBill(text).items.map((i) => [i.description, i.quantity, i.price]);

describe("parseVoiceBill in English", () => {
  it("reads a whole bill said in one go", () => {
    const v = parseVoiceBill(
      "vehicle number KL 07 AB 1234 customer name Rajesh Kumar phone 98765 43210 engine oil 450 brake pad 1150 labour 500",
    );
    expect(v.vehicleReg).toBe("KL 07 AB 1234");
    expect(v.customerName).toBe("Rajesh Kumar");
    expect(v.phone).toBe("98765 43210");
    expect(v.items.map((i) => [i.description, i.quantity, i.price])).toEqual([
      ["Engine oil", "1", "450"],
      ["Brake pad", "1", "1150"],
    ]);
    expect(v.labour).toBe("500");
    expect(v.leftover).toEqual([]);
  });

  it("finds the vehicle and phone without their names", () => {
    const v = parseVoiceBill("kl7ab1234 Rajesh 9876543210 engine oil 450");
    expect(v.vehicleReg).toBe("KL 07 AB 1234");
    expect(v.customerName).toBe("Rajesh");
    expect(v.phone).toBe("98765 43210");
    expect(v.items).toHaveLength(1);
  });

  it("joins a vehicle number said in pieces", () => {
    expect(parseVoiceBill("K L 07 A B 12 34").vehicleReg).toBe("KL 07 AB 1234");
    expect(parseVoiceBill("vehicle KL seven AB twelve thirty four").vehicleReg).toBe("KL 07 AB 1234");
  });

  it("reads a phone number said digit by digit", () => {
    expect(parseVoiceBill("phone nine eight seven six five four three two one zero").phone).toBe("98765 43210");
    expect(parseVoiceBill("mobile double nine four seven six five four three two one").phone).toBe("99476 54321");
    expect(parseVoiceBill("phone +91 98765 43210").phone).toBe("98765 43210");
  });

  it("splits the name from the first item", () => {
    const v = parseVoiceBill("customer Rajesh engine oil 450");
    expect(v.customerName).toBe("Rajesh");
    expect(items("customer Rajesh engine oil 450")).toEqual([["Engine oil", "1", "450"]]);
  });

  it("reads prices said in words", () => {
    expect(items("engine oil four fifty, brake pad eleven fifty")).toEqual([
      ["Engine oil", "1", "450"],
      ["Brake pad", "1", "1150"],
    ]);
    expect(items("clutch plate one thousand two hundred fifty")).toEqual([["Clutch plate", "1", "1250"]]);
    expect(items("chain set 4:50")).toEqual([["Chain set", "1", "450"]]);
    expect(items("air filter ₹1,150")).toEqual([["Air filter", "1", "1150"]]);
  });

  it("reads quantities", () => {
    expect(items("2 brake pad 575")).toEqual([["Brake pad", "2", "575"]]);
    expect(items("engine oil 1.5 litre 400")).toEqual([["Engine oil", "1.5", "400"]]);
    expect(items("spark plug 2 x 150")).toEqual([["Spark plug", "2", "150"]]);
    expect(items("two bulbs 60 rupees")).toEqual([["Bulbs", "2", "60"]]);
  });

  it("reads charges and discount", () => {
    const v = parseVoiceBill("labour 500 washing 150 painting 2000 discount 10 percent");
    expect([v.labour, v.washing, v.painting]).toEqual(["500", "150", "2000"]);
    expect(v.discount).toEqual({ mode: "percent", value: "10" });
    expect(parseVoiceBill("discount 100").discount).toEqual({ mode: "amount", value: "100" });
  });

  it("takes the name said after the vehicle number", () => {
    const v = parseVoiceBill("KL 65 F 9087 Jose oil change 600");
    expect([v.vehicleReg, v.customerName]).toEqual(["KL 65 F 9087", "Jose"]);
    expect(v.items.map((i) => i.description)).toEqual(["Oil change"]);
    expect(parseVoiceBill("KL 65 F 9087 front brake pad 600").customerName).toBe("");
  });

  it("skips words like each and rupees", () => {
    expect(items("2 spark plug 150 rupees each")).toEqual([["Spark plug", "2", "150"]]);
  });

  it("does not take a price for a vehicle number", () => {
    const v = parseVoiceBill("pick up 1150");
    expect(v.vehicleReg).toBe("");
    expect(v.items).toEqual([{ description: "Pick up", quantity: "1", price: "1150", known: false }]);
  });
});

describe("parseVoiceBill in Malayalam", () => {
  it("reads a Malayalam bill", () => {
    const v = parseVoiceBill("വണ്ടി നമ്പർ കെ എൽ 07 എ ബി 1234 പേര് രാജേഷ് എഞ്ചിൻ ഓയിൽ 450 രൂപ ബ്രേക്ക് പാഡ് 1150 കൂലി 500");
    expect(v.vehicleReg).toBe("KL 07 AB 1234");
    expect(v.customerName).toBe("രാജേഷ്");
    expect(v.items.map((i) => [i.description, i.price])).toEqual([
      ["എഞ്ചിൻ ഓയിൽ", "450"],
      ["ബ്രേക്ക് പാഡ്", "1150"],
    ]);
    expect(v.labour).toBe("500");
  });

  it("reads numbers said in Malayalam", () => {
    expect(items("ഓയിൽ നാനൂറ്റി അമ്പത്")).toEqual([["ഓയിൽ", "1", "450"]]);
    expect(items("ചെയിൻ ആയിരത്തി അഞ്ഞൂറ്")).toEqual([["ചെയിൻ", "1", "1500"]]);
    expect(items("ബൾബ് ഇരുപത്തിയഞ്ച്")).toEqual([["ബൾബ്", "1", "25"]]);
    expect(items("രണ്ട് എണ്ണം പ്ലഗ് 150")).toEqual([["പ്ലഗ്", "2", "150"]]);
    expect(items("ഓയിൽ ൪൫൦")).toEqual([["ഓയിൽ", "1", "450"]]);
  });

  it("understands English words written in Malayalam letters", () => {
    const v = parseVoiceBill("കസ്റ്റമർ ബിനു ലേബർ 300 ഡിസ്കൗണ്ട് 50");
    expect(v.customerName).toBe("ബിനു");
    expect(v.labour).toBe("300");
    expect(v.discount).toEqual({ mode: "amount", value: "50" });
  });

  it("reads a bill with English numbers in Malayalam letters", () => {
    const v = parseVoiceBill("കെ എൽ സെവൻ എ ബി ട്വൽവ് തേർട്ടി ഫോർ ബ്രേക്ക് പാഡ് ഇലവൻ ഫിഫ്റ്റി ലേബർ ഫൈവ് ഹൺഡ്രഡ്");
    expect(v.vehicleReg).toBe("KL 07 AB 1234");
    expect(v.items.map((i) => [i.description, i.price])).toEqual([["ബ്രേക്ക് പാഡ്", "1150"]]);
    expect(v.labour).toBe("500");
  });

  it("drops the case ending from an item name", () => {
    expect(items("ഓയിലിന് 450")).toEqual([["ഓയിൽ", "1", "450"]]);
  });
});

describe("matching the workshop's own items", () => {
  const known = [
    { description: "Engine oil", price: "450" },
    { description: "Brake pad", price: "1150" },
    { description: "Chain sprocket kit", price: "1800" },
  ];

  it("gives similar sounding names the same key", () => {
    expect(soundKey("engine oil")).toBe(soundKey("എഞ്ചിൻ ഓയിൽ"));
    expect(soundKey("brake pad")).toBe(soundKey("ബ്രേക്ക് പാഡ്"));
  });

  it("uses the workshop's spelling", () => {
    expect(matchKnownItem("എഞ്ചിൻ ഓയിൽ", known)?.description).toBe("Engine oil");
    expect(matchKnownItem("ENGINE OIL", known)?.description).toBe("Engine oil");
    expect(matchKnownItem("headlight", known)).toBeNull();
  });

  it("fills the last price when none was said", () => {
    const v = parseVoiceBill("എഞ്ചിൻ ഓയിൽ, ബ്രേക്ക് പാഡ് 1200, headlight", known);
    expect(v.items.map((i) => [i.description, i.price, i.known])).toEqual([
      ["Engine oil", "450", true],
      ["Brake pad", "1200", true],
    ]);
    expect(v.leftover).toEqual(["Headlight"]);
  });
});

describe("parseVoiceComplaint", () => {
  it("reads a spoken complaint", () => {
    const v = parseVoiceComplaint(
      "vehicle number KL 07 AB 1234 name Rajesh phone 98765 43210 model Splendor Plus km 12500 brake not working and chain noise advance 500",
    );
    expect(v).toEqual({
      customerName: "Rajesh",
      phone: "98765 43210",
      vehicleReg: "KL 07 AB 1234",
      vehicleName: "Splendor Plus",
      odometerKm: "12500",
      advance: "500",
      description: "Brake not working and chain noise",
    });
  });

  it("takes the name after the vehicle number and km said after the number", () => {
    const v = parseVoiceComplaint("KL 65 F 9087 Jose starting problem 23000 km");
    expect([v.vehicleReg, v.customerName, v.odometerKm, v.description]).toEqual(["KL 65 F 9087", "Jose", "23000", "Starting problem"]);
    expect(parseVoiceComplaint("KL 65 F 9087 engine noise").customerName).toBe("");
  });

  it("reads a Malayalam complaint", () => {
    const v = parseVoiceComplaint("കെ എൽ 07 എ ബി 1234 പേര് ബിനു ബ്രേക്ക് പിടിക്കുന്നില്ല അഡ്വാൻസ് അഞ്ഞൂറ്");
    expect([v.vehicleReg, v.customerName, v.advance, v.description]).toEqual(["KL 07 AB 1234", "ബിനു", "500", "ബ്രേക്ക് പിടിക്കുന്നില്ല"]);
  });
});

describe("speaking into one field", () => {
  it("reads amounts", () => {
    expect(spokenNumber("four fifty")).toBe("450");
    expect(spokenNumber("₹1,150 rupees")).toBe("1150");
    expect(spokenNumber("നാനൂറ്റി അമ്പത് രൂപ")).toBe("450");
    expect(spokenNumber("10 percent")).toBe("10");
    expect(spokenNumber("1.5")).toBe("1.5");
    expect(spokenNumber("nothing")).toBe("nothing");
    expect(spokenNumber("4 50")).toBe("450");
    expect(spokenNumber("12 500")).toBe("12500");
    expect(spokenNumber("Rs.500")).toBe("500");
  });

  it("reads English number words written in Malayalam letters", () => {
    expect(spokenNumber("ഫോർ ഫിഫ്റ്റി")).toBe("450");
    expect(spokenNumber("ഫൈവ് ഹൺഡ്രഡ്")).toBe("500");
    expect(spokenNumber("വൺ തൗസൻഡ് ടു ഹൺഡ്രഡ്")).toBe("1200");
    expect(spokenNumber("നാനൂറ്റിയമ്പത്")).toBe("450");
    expect(spokenNumber("ആയിരത്തിയഞ്ഞൂറ്")).toBe("1500");
    expect(spokenPhone("നൈൻ എയ്റ്റ് സെവൻ സിക്സ് ഫൈവ് ഫോർ ത്രീ ടു വൺ സീറോ")).toBe("98765 43210");
    expect(spokenPhone("ഡബിൾ നൈൻ ഫോർ സെവൻ സിക്സ് ഫൈവ് ഫോർ ത്രീ ടു വൺ")).toBe("99476 54321");
    expect(spokenReg("കെ എൽ സീറോ സെവൻ എ ബി വൺ ടു ത്രീ ഫോർ")).toBe("KL 07 AB 1234");
    expect(spokenReg("കെ എൽ സെവൻ എ ബി ട്വൽവ് തേർട്ടി ഫോർ")).toBe("KL 07 AB 1234");
  });

  it("reads phone and vehicle numbers", () => {
    expect(spokenPhone("nine eight seven six five four three two one zero")).toBe("98765 43210");
    expect(spokenPhone("0484 2345678")).toBe("04842345678");
    expect(spokenReg("K L seven A B twelve thirty four")).toBe("KL 07 AB 1234");
    expect(spokenReg("കെ എൽ 07 എ ബി 1234")).toBe("KL 07 AB 1234");
  });

  it("tidies names and text", () => {
    expect(spokenName("rajesh kumar")).toBe("Rajesh Kumar");
    expect(spokenText("near  st marys church")).toBe("Near st marys church");
  });

  it("reads a whole part line", () => {
    expect(spokenItem("2 brake pad 575")).toEqual({ description: "Brake pad", quantity: "2", price: "575" });
    expect(spokenItem("front mudguard")).toEqual({ description: "Front mudguard" });
  });
});
