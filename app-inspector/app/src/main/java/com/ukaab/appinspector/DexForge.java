package com.ukaab.appinspector;

import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;

/**
 * A small dex compiler: readable source in, a valid, loadable {@code classes.dex}
 * out — on the phone, with no toolchain.
 *
 * <p>The language is an <em>assembler</em>, not Java: writing a Java front end
 * (types, generics, overload resolution, the whole class library contract) is a
 * multi-year project, while the useful job here is to let a person add real,
 * runnable code to a copy of an app. One method is a sequence of dalvik
 * instructions between {@code method} and {@code end}:
 *
 * <pre>
 * class Lcom/example/Fix;
 * method public static int twice(int)
 *   add-int v0, p0, p0
 *   return v0
 * end
 * </pre>
 *
 * <p>The output carries the header, string/type/proto/field/method/class tables
 * (each sorted the way the format requires), class data, code items, type lists,
 * a map list, and the SHA-1 signature and Adler-32 checksum. Every result is read
 * back with {@link PackageFiles.Dex} before it is accepted, so a mistake is a
 * message and never a corrupt file.
 */
final class DexForge {

    /** One line of compiler output. */
    static final class Note {
        final String text;
        final boolean error;

        Note(String text, boolean error) {
            this.text = text;
            this.error = error;
        }
    }

    static final class Result {
        byte[] dex;
        String error = "";
        final List<Note> notes = new ArrayList<>();
        int classes;
        int methods;
        int bytes;
        String className = "";
        String dump = "";

        boolean ok() {
            return dex != null && error.isEmpty();
        }
    }

    static final String SAMPLE = "// A whole class in the compiler's language.\n"
            + "// class <descriptor>, then methods, each ending with 'end'.\n"
            + "class Lcom/ukaab/mine/Hello;\n"
            + "super Ljava/lang/Object;\n"
            + "source Hello.smali\n\n"
            + "method public static int twice(int)\n"
            + "  add-int v0, p0, p0\n"
            + "  return v0\n"
            + "end\n\n"
            + "method public static int count(int)\n"
            + "  const/4 v0, 0\n"
            + "  const/4 v1, 1\n"
            + "again:\n"
            + "  if-gt v1, p0, done\n"
            + "  add-int v0, v0, v1\n"
            + "  add-int/lit8 v1, v1, 1\n"
            + "  goto again\n"
            + "done:\n"
            + "  return v0\n"
            + "end\n";

    static final String GUIDE =
            "WHAT THIS COMPILES\n"
            + "Dalvik assembly, the same instructions a Java compiler ends up\n"
            + "producing. It is not Java: there are no classes-with-generics,\n"
            + "no overload resolution and no imports. You write the instructions.\n\n"
            + "SHAPE OF A FILE\n"
            + "  class Lcom/you/Thing;        one class per file\n"
            + "  super Ljava/lang/Object;      its parent\n"
            + "  implements Ljava/lang/Runnable;   optional, repeatable\n"
            + "  source Thing.smali            optional file name\n"
            + "  field private int total        a field\n"
            + "  method public static int add(int,int)\n"
            + "    add-int v0, p0, p1\n"
            + "    return v0\n"
            + "  end\n\n"
            + "REGISTERS\n"
            + "  v0..v255 are locals, p0.. are parameters, counted from the top.\n"
            + "  .registers N sets the total; if you leave it out the compiler\n"
            + "  works it out for you. Parameters always sit above the locals.\n\n"
            + "LABELS\n"
            + "  name: on its own line, jumped to with goto name / if-eqz v0, name\n\n"
            + "INSTRUCTIONS\n"
            + "  moves, returns, const, const-string, const-class, check-cast,\n"
            + "  instance-of, new-instance, new-array, array-length, aget/aput,\n"
            + "  iget/iput, sget/sput, invoke-* (and /range), arithmetic,\n"
            + "  conversions, comparisons, if-* and goto, throw, monitor-*.\n\n"
            + "CALLING THE PLATFORM\n"
            + "  Any class the device already has can be called. The compiler\n"
            + "  adds the reference for you; nothing extra to declare:\n"
            + "    sget-object v0, Ljava/lang/System;->out:Ljava/io/PrintStream;\n"
            + "    const-string v1, \"hello\"\n"
            + "    invoke-virtual {v0, v1}, Ljava/io/PrintStream;->println(Ljava/lang/String;)V\n\n"
            + "WHAT YOU GET\n"
            + "  A real classes.dex: header, id tables, class data, code items,\n"
            + "  map list, SHA-1 and checksum. It is read back and checked before\n"
            + "  you are offered it, so a mistake is a message, not a broken file.\n\n"
            + "WHERE IT GOES\n"
            + "  'Put in APK' writes it beside the app's own code as classes2.dex\n"
            + "  in a copy you export. Android will only install that copy once it\n"
            + "  is signed, and the copy runs with the app's own permissions —\n"
            + "  it cannot reach into another app or run code the app never had.\n";

    // ------------------------------------------------------------- opcodes

    private static final int NOP = 0x00, MOVE = 0x01, MOVE_WIDE = 0x04, MOVE_OBJECT = 0x07,
            MOVE_RESULT = 0x0A, MOVE_RESULT_WIDE = 0x0B, MOVE_RESULT_OBJECT = 0x0C,
            MOVE_EXCEPTION = 0x0D, RETURN_VOID = 0x0E, RETURN = 0x0F, RETURN_WIDE = 0x10,
            RETURN_OBJECT = 0x11, CONST_4 = 0x12, CONST_16 = 0x13, CONST = 0x14,
            CONST_HIGH16 = 0x15, CONST_WIDE_16 = 0x16, CONST_WIDE = 0x17,
            CONST_WIDE_HIGH16 = 0x19, CONST_STRING = 0x1A, CONST_STRING_JUMBO = 0x1B,
            MONITOR_ENTER = 0x1D, MONITOR_EXIT = 0x1E, CHECK_CAST = 0x1F, INSTANCE_OF = 0x20,
            ARRAY_LENGTH = 0x21, NEW_INSTANCE = 0x22, NEW_ARRAY = 0x23,
            FILLED_NEW_ARRAY = 0x24, THROW = 0x27, GOTO = 0x28, GOTO_16 = 0x29,
            CMPL_FLOAT = 0x2D, CMPG_FLOAT = 0x2E, CMP_LONG = 0x31, IF_EQ = 0x32,
            IF_NE = 0x33, IF_LT = 0x34, IF_GE = 0x35, IF_GT = 0x36, IF_LE = 0x37,
            IF_EQZ = 0x38, IF_NEZ = 0x39, IF_LTZ = 0x3A, IF_GEZ = 0x3B, IF_GTZ = 0x3C,
            IF_LEZ = 0x3D, AGET = 0x44, AGET_WIDE = 0x45, AGET_OBJECT = 0x46,
            APUT = 0x4B, APUT_WIDE = 0x4C, APUT_OBJECT = 0x4D, IGET = 0x52, IGET_WIDE = 0x53,
            IGET_OBJECT = 0x54, IPUT = 0x59, IPUT_WIDE = 0x5A, IPUT_OBJECT = 0x5B,
            SGET = 0x60, SGET_WIDE = 0x61, SGET_OBJECT = 0x62, SPUT = 0x67, SPUT_WIDE = 0x68,
            SPUT_OBJECT = 0x69, INVOKE_VIRTUAL = 0x6E, INVOKE_SUPER = 0x6F,
            INVOKE_DIRECT = 0x70, INVOKE_STATIC = 0x71, INVOKE_INTERFACE = 0x72,
            INVOKE_VIRTUAL_RANGE = 0x74, INVOKE_STATIC_RANGE = 0x77,
            NEG_INT = 0x7B, NOT_INT = 0x7C, NEG_LONG = 0x7D, NOT_LONG = 0x7E,
            NEG_FLOAT = 0x7F, NEG_DOUBLE = 0x80, INT_TO_LONG = 0x81, INT_TO_FLOAT = 0x82,
            INT_TO_DOUBLE = 0x83, LONG_TO_INT = 0x84, LONG_TO_FLOAT = 0x85,
            LONG_TO_DOUBLE = 0x86, FLOAT_TO_INT = 0x87, FLOAT_TO_LONG = 0x88,
            FLOAT_TO_DOUBLE = 0x89, DOUBLE_TO_INT = 0x8A, DOUBLE_TO_LONG = 0x8B,
            DOUBLE_TO_FLOAT = 0x8C, INT_TO_BYTE = 0x8D, INT_TO_CHAR = 0x8E,
            INT_TO_SHORT = 0x8F, ADD_INT = 0x90, SUB_INT = 0x91, MUL_INT = 0x92,
            DIV_INT = 0x93, REM_INT = 0x94, AND_INT = 0x95, OR_INT = 0x96, XOR_INT = 0x97,
            SHL_INT = 0x98, SHR_INT = 0x99, USHR_INT = 0x9A, ADD_LONG = 0x9B,
            SUB_LONG = 0x9C, MUL_LONG = 0x9D, DIV_LONG = 0x9E, REM_LONG = 0x9F,
            AND_LONG = 0xA0, OR_LONG = 0xA1, XOR_LONG = 0xA2, SHL_LONG = 0xA3,
            SHR_LONG = 0xA4, USHR_LONG = 0xA5, ADD_FLOAT = 0xA6, SUB_FLOAT = 0xA7,
            MUL_FLOAT = 0xA8, DIV_FLOAT = 0xA9, REM_FLOAT = 0xAA, ADD_DOUBLE = 0xAB,
            SUB_DOUBLE = 0xAC, MUL_DOUBLE = 0xAD, DIV_DOUBLE = 0xAE, REM_DOUBLE = 0xAF,
            ADD_INT_2ADDR = 0xB0, SUB_INT_2ADDR = 0xB1, MUL_INT_2ADDR = 0xB2,
            DIV_INT_2ADDR = 0xB3, REM_INT_2ADDR = 0xB4, AND_INT_2ADDR = 0xB5,
            OR_INT_2ADDR = 0xB6, XOR_INT_2ADDR = 0xB7, SHL_INT_2ADDR = 0xB8,
            SHR_INT_2ADDR = 0xB9, USHR_INT_2ADDR = 0xBA, ADD_DOUBLE_2ADDR = 0xCB,
            ADD_INT_LIT16 = 0xD0, RSUB_INT = 0xD1, MUL_INT_LIT16 = 0xD2,
            DIV_INT_LIT16 = 0xD3, REM_INT_LIT16 = 0xD4, AND_INT_LIT16 = 0xD5,
            OR_INT_LIT16 = 0xD6, XOR_INT_LIT16 = 0xD7, ADD_INT_LIT8 = 0xD8,
            RSUB_INT_LIT8 = 0xD9, MUL_INT_LIT8 = 0xDA, DIV_INT_LIT8 = 0xDB,
            REM_INT_LIT8 = 0xDC, AND_INT_LIT8 = 0xDD, OR_INT_LIT8 = 0xDE,
            XOR_INT_LIT8 = 0xDF, SHL_INT_LIT8 = 0xE0, SHR_INT_LIT8 = 0xE1,
            USHR_INT_LIT8 = 0xE2;

    private static final int F_NONE = 0, F_11X = 1, F_12X = 2, F_11N = 3, F_21S = 4,
            F_31I = 5, F_21H = 6, F_21C_STRING = 7, F_31C_STRING = 8, F_21C_TYPE = 9,
            F_22C_TYPE = 10, F_35C_TYPE = 11, F_10T = 12, F_20T = 13, F_30T = 14,
            F_23X = 16, F_22T = 17, F_21T = 18, F_22C_FIELD = 19, F_21C_FIELD = 20,
            F_35C_METHOD = 21, F_3RC_METHOD = 22, F_22S = 23, F_22B = 24, F_51L = 25;

    private static final Map<String, int[]> OPCODES = new LinkedHashMap<>();

    private static void op(String name, int format, int code) {
        OPCODES.put(name, new int[]{format, code});
    }

    static {
        op("nop", F_NONE, NOP);
        op("move", F_12X, MOVE);
        op("move-wide", F_12X, MOVE_WIDE);
        op("move-object", F_12X, MOVE_OBJECT);
        op("move-result", F_11X, MOVE_RESULT);
        op("move-result-wide", F_11X, MOVE_RESULT_WIDE);
        op("move-result-object", F_11X, MOVE_RESULT_OBJECT);
        op("move-exception", F_11X, MOVE_EXCEPTION);
        op("return-void", F_NONE, RETURN_VOID);
        op("return", F_11X, RETURN);
        op("return-wide", F_11X, RETURN_WIDE);
        op("return-object", F_11X, RETURN_OBJECT);
        op("const/4", F_11N, CONST_4);
        op("const/16", F_21S, CONST_16);
        op("const", F_31I, CONST);
        op("const/high16", F_21H, CONST_HIGH16);
        op("const-wide/16", F_21S, CONST_WIDE_16);
        op("const-wide/32", F_31I, CONST_WIDE);
        op("const-wide/high16", F_21H, CONST_WIDE_HIGH16);
        op("const-wide", F_51L, 0x18);
        op("const-string", F_21C_STRING, CONST_STRING);
        op("const-string/jumbo", F_31C_STRING, CONST_STRING_JUMBO);
        op("monitor-enter", F_11X, MONITOR_ENTER);
        op("monitor-exit", F_11X, MONITOR_EXIT);
        op("check-cast", F_21C_TYPE, CHECK_CAST);
        op("instance-of", F_22C_TYPE, INSTANCE_OF);
        op("array-length", F_12X, ARRAY_LENGTH);
        op("new-instance", F_21C_TYPE, NEW_INSTANCE);
        op("new-array", F_22C_TYPE, NEW_ARRAY);
        op("filled-new-array", F_35C_TYPE, FILLED_NEW_ARRAY);
        op("throw", F_11X, THROW);
        op("goto", F_10T, GOTO);
        op("goto/16", F_20T, GOTO_16);
        op("goto/32", F_30T, 0x2A);
        op("cmpl-float", F_23X, CMPL_FLOAT);
        op("cmpg-float", F_23X, CMPG_FLOAT);
        op("cmp-long", F_23X, CMP_LONG);
        op("if-eq", F_22T, IF_EQ);
        op("if-ne", F_22T, IF_NE);
        op("if-lt", F_22T, IF_LT);
        op("if-ge", F_22T, IF_GE);
        op("if-gt", F_22T, IF_GT);
        op("if-le", F_22T, IF_LE);
        op("if-eqz", F_21T, IF_EQZ);
        op("if-nez", F_21T, IF_NEZ);
        op("if-ltz", F_21T, IF_LTZ);
        op("if-gez", F_21T, IF_GEZ);
        op("if-gtz", F_21T, IF_GTZ);
        op("if-lez", F_21T, IF_LEZ);
        op("aget", F_23X, AGET);
        op("aget-wide", F_23X, AGET_WIDE);
        op("aget-object", F_23X, AGET_OBJECT);
        op("aput", F_23X, APUT);
        op("aput-wide", F_23X, APUT_WIDE);
        op("aput-object", F_23X, APUT_OBJECT);
        op("iget", F_22C_FIELD, IGET);
        op("iget-wide", F_22C_FIELD, IGET_WIDE);
        op("iget-object", F_22C_FIELD, IGET_OBJECT);
        op("iput", F_22C_FIELD, IPUT);
        op("iput-wide", F_22C_FIELD, IPUT_WIDE);
        op("iput-object", F_22C_FIELD, IPUT_OBJECT);
        op("sget", F_21C_FIELD, SGET);
        op("sget-wide", F_21C_FIELD, SGET_WIDE);
        op("sget-object", F_21C_FIELD, SGET_OBJECT);
        op("sput", F_21C_FIELD, SPUT);
        op("sput-wide", F_21C_FIELD, SPUT_WIDE);
        op("sput-object", F_21C_FIELD, SPUT_OBJECT);
        op("invoke-virtual", F_35C_METHOD, INVOKE_VIRTUAL);
        op("invoke-super", F_35C_METHOD, INVOKE_SUPER);
        op("invoke-direct", F_35C_METHOD, INVOKE_DIRECT);
        op("invoke-static", F_35C_METHOD, INVOKE_STATIC);
        op("invoke-interface", F_35C_METHOD, INVOKE_INTERFACE);
        op("invoke-virtual/range", F_3RC_METHOD, INVOKE_VIRTUAL_RANGE);
        op("invoke-static/range", F_3RC_METHOD, INVOKE_STATIC_RANGE);
        op("neg-int", F_12X, NEG_INT);
        op("not-int", F_12X, NOT_INT);
        op("neg-long", F_12X, NEG_LONG);
        op("not-long", F_12X, NOT_LONG);
        op("neg-float", F_12X, NEG_FLOAT);
        op("neg-double", F_12X, NEG_DOUBLE);
        op("int-to-long", F_12X, INT_TO_LONG);
        op("int-to-float", F_12X, INT_TO_FLOAT);
        op("int-to-double", F_12X, INT_TO_DOUBLE);
        op("long-to-int", F_12X, LONG_TO_INT);
        op("long-to-float", F_12X, LONG_TO_FLOAT);
        op("long-to-double", F_12X, LONG_TO_DOUBLE);
        op("float-to-int", F_12X, FLOAT_TO_INT);
        op("float-to-long", F_12X, FLOAT_TO_LONG);
        op("float-to-double", F_12X, FLOAT_TO_DOUBLE);
        op("double-to-int", F_12X, DOUBLE_TO_INT);
        op("double-to-long", F_12X, DOUBLE_TO_LONG);
        op("double-to-float", F_12X, DOUBLE_TO_FLOAT);
        op("int-to-byte", F_12X, INT_TO_BYTE);
        op("int-to-char", F_12X, INT_TO_CHAR);
        op("int-to-short", F_12X, INT_TO_SHORT);
        op("add-int", F_23X, ADD_INT);
        op("sub-int", F_23X, SUB_INT);
        op("mul-int", F_23X, MUL_INT);
        op("div-int", F_23X, DIV_INT);
        op("rem-int", F_23X, REM_INT);
        op("and-int", F_23X, AND_INT);
        op("or-int", F_23X, OR_INT);
        op("xor-int", F_23X, XOR_INT);
        op("shl-int", F_23X, SHL_INT);
        op("shr-int", F_23X, SHR_INT);
        op("ushr-int", F_23X, USHR_INT);
        op("add-long", F_23X, ADD_LONG);
        op("sub-long", F_23X, SUB_LONG);
        op("mul-long", F_23X, MUL_LONG);
        op("div-long", F_23X, DIV_LONG);
        op("rem-long", F_23X, REM_LONG);
        op("and-long", F_23X, AND_LONG);
        op("or-long", F_23X, OR_LONG);
        op("xor-long", F_23X, XOR_LONG);
        op("shl-long", F_23X, SHL_LONG);
        op("shr-long", F_23X, SHR_LONG);
        op("ushr-long", F_23X, USHR_LONG);
        op("add-float", F_23X, ADD_FLOAT);
        op("sub-float", F_23X, SUB_FLOAT);
        op("mul-float", F_23X, MUL_FLOAT);
        op("div-float", F_23X, DIV_FLOAT);
        op("rem-float", F_23X, REM_FLOAT);
        op("add-double", F_23X, ADD_DOUBLE);
        op("sub-double", F_23X, SUB_DOUBLE);
        op("mul-double", F_23X, MUL_DOUBLE);
        op("div-double", F_23X, DIV_DOUBLE);
        op("rem-double", F_23X, REM_DOUBLE);
        op("add-int/2addr", F_12X, ADD_INT_2ADDR);
        op("sub-int/2addr", F_12X, SUB_INT_2ADDR);
        op("mul-int/2addr", F_12X, MUL_INT_2ADDR);
        op("div-int/2addr", F_12X, DIV_INT_2ADDR);
        op("rem-int/2addr", F_12X, REM_INT_2ADDR);
        op("and-int/2addr", F_12X, AND_INT_2ADDR);
        op("or-int/2addr", F_12X, OR_INT_2ADDR);
        op("xor-int/2addr", F_12X, XOR_INT_2ADDR);
        op("shl-int/2addr", F_12X, SHL_INT_2ADDR);
        op("shr-int/2addr", F_12X, SHR_INT_2ADDR);
        op("ushr-int/2addr", F_12X, USHR_INT_2ADDR);
        op("add-double/2addr", F_12X, ADD_DOUBLE_2ADDR);
        op("add-int/lit16", F_22S, ADD_INT_LIT16);
        op("rsub-int", F_22S, RSUB_INT);
        op("mul-int/lit16", F_22S, MUL_INT_LIT16);
        op("div-int/lit16", F_22S, DIV_INT_LIT16);
        op("rem-int/lit16", F_22S, REM_INT_LIT16);
        op("and-int/lit16", F_22S, AND_INT_LIT16);
        op("or-int/lit16", F_22S, OR_INT_LIT16);
        op("xor-int/lit16", F_22S, XOR_INT_LIT16);
        op("add-int/lit8", F_22B, ADD_INT_LIT8);
        op("rsub-int/lit8", F_22B, RSUB_INT_LIT8);
        op("mul-int/lit8", F_22B, MUL_INT_LIT8);
        op("div-int/lit8", F_22B, DIV_INT_LIT8);
        op("rem-int/lit8", F_22B, REM_INT_LIT8);
        op("and-int/lit8", F_22B, AND_INT_LIT8);
        op("or-int/lit8", F_22B, OR_INT_LIT8);
        op("xor-int/lit8", F_22B, XOR_INT_LIT8);
        op("shl-int/lit8", F_22B, SHL_INT_LIT8);
        op("shr-int/lit8", F_22B, SHR_INT_LIT8);
        op("ushr-int/lit8", F_22B, USHR_INT_LIT8);
    }

    // ------------------------------------------------------------- compile

    /** Compiles source to a dex. Never throws: failures land in {@link Result#error}. */
    static Result compile(String source) {
        Result result = new Result();
        try {
            new Forge(source, result).run();
        } catch (Throwable unexpected) {
            result.dex = null;
            if (result.error.isEmpty()) {
                result.error = "The compiler stopped: " + unexpected.getClass().getSimpleName()
                        + (unexpected.getMessage() == null ? "" : " · " + unexpected.getMessage());
            }
        }
        return result;
    }

    /** One compile: parses, indexes, assembles and writes the file. */
    private static final class Forge {
        private final String source;
        private final Result result;

        private final List<String> strings = new ArrayList<>();
        private final Map<String, Integer> stringIndex = new LinkedHashMap<>();
        private final List<String> types = new ArrayList<>();
        private final Map<String, Integer> typeIndex = new LinkedHashMap<>();
        private final List<Proto> protos = new ArrayList<>();
        private final Map<String, Proto> protoByKey = new LinkedHashMap<>();
        private final List<FieldDef> fields = new ArrayList<>();
        private final Map<String, FieldDef> fieldByKey = new LinkedHashMap<>();
        private final List<Method> methods = new ArrayList<>();
        private final Map<String, Method> methodByKey = new LinkedHashMap<>();
        private final List<Clazz> classes = new ArrayList<>();
        private String sourceFile;

        Forge(String source, Result result) {
            this.source = source == null ? "" : source;
            this.result = result;
        }

        void run() {
            try {
                parse();
                if (!result.error.isEmpty()) return;
                if (classes.isEmpty()) {
                    fail("There is no class yet. Start the file with: class Lcom/example/Fix;");
                    return;
                }
                build();
            } catch (Throwable slip) {
                // A malformed line must never reach the caller as an exception: the screen that
                // asked for the compile has nothing to catch it with.
                fail("The compiler stopped on this file: " + slip.getClass().getSimpleName()
                        + (slip.getMessage() == null ? "" : " · " + slip.getMessage()));
            }
        }

        private void build() {
            // Discover every descriptor and string first, so the id tables can be
            // sorted before any instruction index is baked into the output.
            discover();
            for (int pass = 0; pass < 4; pass++) {
                int before = strings.size() + types.size() + methods.size() + fields.size();
                indexIds();
                assemble();
                if (!result.error.isEmpty()) return;
                if (strings.size() + types.size() + methods.size() + fields.size() == before) {
                    break;
                }
            }
            indexIds();
            assemble();
            if (!result.error.isEmpty()) return;
            byte[] dex = write();
            if (dex == null) return;
            String dump = PackageFiles.Dex.dump(dex);
            if (dump.startsWith("Could not decode") || dump.startsWith("Not a dex")) {
                fail("The compiled dex does not read back, so it was discarded ("
                        + dump.replace('\n', ' ').trim() + ").");
                return;
            }
            for (Clazz clazz : classes) {
                if (!dump.contains(clazz.name)) {
                    fail("The compiled dex does not list " + pretty(clazz.name)
                            + ", so it was discarded.");
                    return;
                }
            }
            result.dex = dex;
            result.dump = dump;
            result.bytes = dex.length;
            result.classes = classes.size();
            int declared = 0;
            for (Method method : methods) if (method.declared) declared++;
            result.methods = declared;
            result.className = pretty(classes.get(0).name);
            result.notes.add(new Note("Compiled " + classes.size() + " class"
                    + (classes.size() == 1 ? "" : "es") + ", " + methods.size() + " method"
                    + (methods.size() == 1 ? "" : "s") + " · " + dex.length + " bytes", false));
        }

        // ---------------------------------------------------------- parsing

        private void parse() {
            Clazz current = null;
            Method method = null;
            String[] lines = source.split("\n", -1);
            for (int i = 0; i < lines.length; i++) {
                int number = i + 1;
                String line = strip(lines[i]).trim();
                if (line.isEmpty()) continue;
                String lower = line.toLowerCase(Locale.ROOT);
                if (method != null) {
                    if (lower.equals("end")) {
                        method = null;
                    } else {
                        method.lines.add(new SourceLine(number, line));
                    }
                    continue;
                }
                if (lower.startsWith("class ")) {
                    String name = typeOf(line.substring(6));
                    for (Clazz clazz : classes) {
                        if (clazz.name.equals(name)) {
                            fail("Line " + number + ": " + pretty(name) + " is declared twice.");
                            return;
                        }
                    }
                    current = new Clazz(name);
                    classes.add(current);
                    continue;
                }
                if (current == null) {
                    fail("Line " + number + ": start with a class, for example "
                            + "class Lcom/example/Fix;");
                    return;
                }
                if (lower.startsWith("super ")) {
                    current.superName = typeOf(line.substring(6));
                    continue;
                }
                if (lower.equals("implements")) {
                    fail("Line " + number + ": name the interface after 'implements'.");
                    return;
                }
                if (lower.startsWith("implements ")) {
                    String list = line.length() > 11 ? line.substring(11) : "";
                    for (String piece : list.split(",")) {
                        if (!piece.trim().isEmpty()) current.interfaces.add(typeOf(piece));
                    }
                    continue;
                }
                if (lower.startsWith("source ")) {
                    sourceFile = line.substring(7).trim().replace("\"", "");
                    continue;
                }
                if (lower.startsWith("field ")) {
                    FieldDef field = parseField(current, line.substring(6), number);
                    if (field == null) return;
                    fieldByKey.put(field.key(), field);
                    current.fields.add(field);
                    continue;
                }
                if (lower.startsWith("method ")) {
                    method = parseMethod(current, line.substring(7), number);
                    if (method == null) return;
                    methods.add(method);
                    methodByKey.put(method.key(), method);
                    current.methods.add(method);
                    continue;
                }
                if (lower.equals("end")) {
                    fail("Line " + number + ": 'end' without a method above it.");
                    return;
                }
                fail("Line " + number + ": expected class, super, implements, field, method or "
                        + "end — got '" + line + "'.");
                return;
            }
            if (method != null) fail("The last method is missing 'end'.");
        }

        private FieldDef parseField(Clazz clazz, String rest, int number) {
            String[] words = rest.trim().split("\\s+");
            if (words.length < 2) {
                fail("Line " + number + ": write field <access> <type> <name> — got '" + rest
                        + "'.");
                return null;
            }
            FieldDef field = new FieldDef();
            field.clazz = clazz.name;
            field.name = words[words.length - 1];
            field.type = typeOf(words[words.length - 2]);
            for (int i = 0; i < words.length - 2; i++) field.access |= accessOf(words[i]);
            return field;
        }

        private Method parseMethod(Clazz clazz, String rest, int number) {
            int open = rest.indexOf('(');
            int close = rest.indexOf(')', open + 1);
            if (open <= 0 || close < 0) {
                fail("Line " + number + ": write method <access> <return> <name>(<types>) — got '"
                        + rest + "'.");
                return null;
            }
            String before = rest.substring(0, open).trim().replaceAll("\\s+", " ");
            String[] words = before.split("\\s+");
            // A constructor may be written as "method public <init>()" with no return type.
            boolean ctor = words[words.length - 1].startsWith("<init>")
                    || words[words.length - 1].startsWith("<clinit>");
            if (words.length < 2 && !ctor) {
                fail("Line " + number + ": write method public static int add(int,int).");
                return null;
            }
            String returnWord = ctor ? "void" : words[words.length - 2];
            if (accessOf(returnWord) != 0) {
                fail("Line " + number + ": '" + returnWord + "' is a flag, not a return type. "
                        + "Write method public void " + words[words.length - 1]
                        + "(...) — the return type comes before the name.");
                return null;
            }
            Method method = new Method();
            method.clazz = clazz.name;
            method.name = words[words.length - 1];
            // A constructor has no return type written in front of it: it is always void.
            method.returns = ctor ? "V" : typeOf(words[words.length - 2]);
            for (int i = 0; i < words.length - (ctor ? 1 : 2); i++) {
                String flag = words[i].toLowerCase(Locale.ROOT);
                if (flag.equals("abstract") || flag.equals("native")) {
                    fail("Line " + number + ": abstract and native methods have no body. Write "
                            + "the instructions, or call the existing method from another class "
                            + "instead.");
                    return null;
                }
                method.access |= accessOf(flag);
            }
            if (method.name.equals("<init>")) method.access |= ACC_CONSTRUCTOR;
            String params = rest.substring(open + 1, close).trim();
            if (!params.isEmpty()) {
                for (String piece : params.split(",")) {
                    if (!piece.trim().isEmpty()) method.params.add(typeOf(piece));
                }
            }
            return method;
        }

        private static int accessOf(String flag) {
            switch (flag.toLowerCase(Locale.ROOT)) {
                case "public":
                    return ACC_PUBLIC;
                case "private":
                    return ACC_PRIVATE;
                case "protected":
                    return ACC_PROTECTED;
                case "static":
                    return ACC_STATIC;
                case "final":
                    return ACC_FINAL;
                case "synchronized":
                    return ACC_SYNCHRONIZED;
                case "volatile":
                    return ACC_VOLATILE;
                case "transient":
                    return ACC_TRANSIENT;
                default:
                    return 0;
            }
        }

        // --------------------------------------------------------- indexing

        /** Interns every string and type the file mentions, in a stable order. */
        private void discover() {
            for (Clazz clazz : classes) {
                internType(clazz.name);
                internType(clazz.superName);
                for (String iface : clazz.interfaces) internType(iface);
                for (FieldDef field : clazz.fields) {
                    internType(field.clazz);
                    internType(field.type);
                    internString(field.name);
                }
                for (Method method : clazz.methods) {
                    internType(method.clazz);
                    internString(method.name);
                    internType(method.returns);
                    for (String param : method.params) internType(param);
                    internString(shorty(method.returns)
                            + method.params.stream().map(Forge::shorty).reduce("",
                            (a, b) -> a + b));
                    for (SourceLine line : method.lines) {
                        String lower = line.text.toLowerCase(Locale.ROOT);
                        if (lower.startsWith("const-string") || lower.startsWith("const-string"
                                + "/jumbo")) {
                            int quote = line.text.indexOf('"');
                            if (quote >= 0) internString(unquote(line.text.substring(quote)));
                        }
                        if (lower.startsWith("check-cast") || lower.startsWith("new-instance")
                                || lower.startsWith("instance-of")
                                || lower.startsWith("new-array")
                                || lower.startsWith("filled-new-array")) {
                            String operand = line.text.substring(line.text.lastIndexOf(' ') + 1)
                                    .trim();
                            internType(typeOf(unquote(operand)));
                        }
                        if (lower.startsWith("sget") || lower.startsWith("sput")
                                || lower.startsWith("iget") || lower.startsWith("iput")) {
                            String symbol = afterRegisters(line.text);
                            if (symbol.contains("->") && symbol.contains(":")) {
                                int arrow = symbol.indexOf("->");
                                int colon = symbol.lastIndexOf(':');
                                internType(typeOf(symbol.substring(0, arrow)));
                                internString(symbol.substring(arrow + 2, colon));
                                internType(typeOf(symbol.substring(colon + 1)));
                            }
                        }
                        if (lower.startsWith("instance-of") || lower.startsWith("const-class")) {
                            String symbol = line.text.substring(line.text.lastIndexOf(' ') + 1);
                            internType(typeOf(unquote(symbol)));
                        }
                        if (lower.startsWith("invoke") || lower.startsWith("filled-new-array")) {
                            String symbol = afterRegisters(line.text);
                            int arrow = symbol.indexOf("->");
                            if (arrow > 0) {
                                String owner = symbol.substring(0, arrow).trim();
                                if (!owner.isEmpty() && (owner.startsWith("L")
                                        || owner.startsWith("["))) {
                                    internType(typeOf(owner));
                                }
                            }
                        }
                    }
                }
            }
            if (sourceFile != null) internString(sourceFile);
        }

        private void internString(String value) {
            if (!stringIndex.containsKey(value)) {
                stringIndex.put(value, strings.size());
                strings.add(value);
            }
        }

        private void internType(String descriptor) {
            if (!typeIndex.containsKey(descriptor)) {
                typeIndex.put(descriptor, types.size());
                types.add(descriptor);
                internString(descriptor);
            }
        }

        /** Sorted id tables, as the format requires before any index is used. */
        private void indexIds() {
            final Map<String, Integer> order = new LinkedHashMap<>(stringIndex);
            types.sort((a, b) -> Integer.compare(order.get(a), order.get(b)));
            typeIndex.clear();
            for (int i = 0; i < types.size(); i++) typeIndex.put(types.get(i), i);

            // Protos, sorted by return type then the parameter list.
            protoByKey.clear();
            List<Proto> unique = new ArrayList<>();
            for (Method method : methods) {
                String key = method.protoKey();
                if (protoByKey.containsKey(key)) continue;
                Proto proto = new Proto(method);
                protoByKey.put(key, proto);
                unique.add(proto);
            }
            unique.sort((a, b) -> {
                int byReturn = Integer.compare(type(a.returns), type(b.returns));
                if (byReturn != 0) return byReturn;
                for (int i = 0; i < Math.min(a.params.size(), b.params.size()); i++) {
                    int byParam = Integer.compare(type(a.params.get(i)), type(b.params.get(i)));
                    if (byParam != 0) return byParam;
                }
                return Integer.compare(a.params.size(), b.params.size());
            });
            protos.clear();
            protos.addAll(unique);
            for (int i = 0; i < protos.size(); i++) protos.get(i).index = i;

            // Fields sorted by class, then name, then type.
            fields.clear();
            fields.addAll(fieldByKey.values());
            fields.sort((a, b) -> {
                int byClass = Integer.compare(type(a.clazz), type(b.clazz));
                if (byClass != 0) return byClass;
                int byName = Integer.compare(string(a.name), string(b.name));
                if (byName != 0) return byName;
                return Integer.compare(type(a.type), type(b.type));
            });
            for (int i = 0; i < fields.size(); i++) fields.get(i).index = i;

            // Methods sorted by class, then name, then proto.
            methods.sort((a, b) -> {
                int byClass = Integer.compare(type(a.clazz), type(b.clazz));
                if (byClass != 0) return byClass;
                int byName = Integer.compare(string(a.name), string(b.name));
                if (byName != 0) return byName;
                return Integer.compare(protoOf(a).index, protoOf(b).index);
            });
            for (int i = 0; i < methods.size(); i++) methods.get(i).index = i;
            // Keep each class's own list in index order too, for class data.
            for (Clazz clazz : classes) {
                clazz.methods.sort((a, b) -> Integer.compare(a.index, b.index));
                clazz.fields.sort((a, b) -> Integer.compare(a.index, b.index));
            }
        }

        private void assemble() {
            for (Method method : new ArrayList<>(methods)) {
                if (!method.declared) continue;
                Assembler assembler = new Assembler(method, this);
                method.code = assembler.run();
                if (!assembler.error.isEmpty()) {
                    fail(assembler.error);
                    return;
                }
            }
        }

        Proto protoOf(Method method) {
            Proto proto = protoByKey.get(method.protoKey());
            if (proto == null) {
                // Cannot happen after indexIds(), but an id table entry without a proto would
                // corrupt the file, so fail loudly instead of writing a half-built dex.
                throw new IllegalStateException("no prototype for " + method.key());
            }
            return proto;
        }

        int type(String descriptor) {
            Integer value = typeIndex.get(descriptor);
            if (value == null) {
                internType(descriptor);
                indexIds();
                value = typeIndex.get(descriptor);
            }
            return value;
        }

        int string(String value) {
            internString(value);
            return stringIndex.get(value);
        }

        FieldDef field(String symbol) {
            return fieldByKey.get(normaliseField(symbol));
        }

        /** Any method the file calls: one it declares, or one the device already has. */
        Method method(String symbol) {
            return methodByKey.get(normaliseMethod(symbol));
        }

        String normaliseMethod(String symbol) {
            String text = symbol.trim();
            int arrow = text.indexOf("->");
            if (arrow < 0) return text;
            String owner = text.substring(0, arrow).trim();
            String rest = text.substring(arrow + 2).trim();
            return typeOf(owner) + "." + rest;
        }

        /**
         * Pulls in a method from the platform (or any other library) as an id-table entry.
         * Nothing is copied: the record only says "this class, this name, this shape", which is
         * exactly what the runtime needs to link the call.
         */
        void externalMethod(String symbol) {
            String text = symbol.trim();
            int arrow = text.indexOf("->");
            if (arrow <= 0) return;
            String owner = typeOf(text.substring(0, arrow).trim());
            if (owner.equals("V") || owner.isEmpty()) return;
            String rest = text.substring(arrow + 2).trim();
            int open = rest.indexOf('(');
            int close = rest.indexOf(')', open + 1);
            if (open <= 0 || close < 0) return;
            Method method = new Method();
            method.clazz = owner;
            method.name = rest.substring(0, open);
            method.returns = typeOf(rest.substring(close + 1).trim());
            method.declared = false;
            for (String param : splitParams(rest.substring(open + 1, close))) {
                method.params.add(typeOf(param));
            }
            if (methodByKey.containsKey(method.key())) return;
            methodByKey.put(method.key(), method);
            methods.add(method);
            internType(owner);
            internString(method.name);
            internType(method.returns);
            for (String param : method.params) internType(param);
            internString(protoShorty(method.returns, method.params));
        }

        /** Pulls in a field from the platform as an id-table entry. */
        void externalField(String symbol) {
            String text = symbol.trim();
            int arrow = text.indexOf("->");
            if (arrow <= 0) return;
            String owner = typeOf(text.substring(0, arrow).trim());
            String rest = text.substring(arrow + 2).trim();
            int colon = rest.lastIndexOf(':');
            if (colon <= 0) return;
            FieldDef field = new FieldDef();
            field.clazz = owner;
            field.name = rest.substring(0, colon);
            field.type = typeOf(rest.substring(colon + 1));
            field.declared = false;
            if (fieldByKey.containsKey(field.key())) return;
            fieldByKey.put(field.key(), field);
            fields.add(field);
            internType(owner);
            internString(field.name);
            internType(field.type);
        }

        private static List<String> splitParams(String text) {
            List<String> out = new ArrayList<>();
            String rest = text.trim();
            while (!rest.isEmpty()) {
                int end = 0;
                while (end < rest.length() && rest.charAt(end) == '[') end++;
                if (end >= rest.length()) break;
                if (rest.charAt(end) == 'L') {
                    int semi = rest.indexOf(';', end);
                    end = semi < 0 ? rest.length() : semi + 1;
                } else {
                    end = end + 1;
                }
                out.add(rest.substring(0, end));
                rest = rest.substring(end).trim();
            }
            return out;
        }

        static String protoShorty(String returns, List<String> params) {
            StringBuilder out = new StringBuilder(shorty(returns));
            for (String param : params) out.append(shorty(param));
            return out.toString();
        }

        String normaliseField(String symbol) {
            String text = symbol.trim();
            int arrow = text.indexOf("->");
            if (arrow < 0) return text;
            return typeOf(text.substring(0, arrow).trim()) + "." + text.substring(arrow + 2).trim();
        }

        // ---------------------------------------------------------- writing

        private Bytes out;

        private byte[] write() {
            if (classes.isEmpty()) return null;
            out = new Bytes();
            int stringIdsOff = 112;
            int typeIdsOff = stringIdsOff + strings.size() * 4;
            int protoIdsOff = typeIdsOff + types.size() * 4;
            int fieldIdsOff = protoIdsOff + protos.size() * 12;
            int methodIdsOff = fieldIdsOff + fields.size() * 8;
            int classDefsOff = methodIdsOff + methods.size() * 8;
            out.zeros(classDefsOff + classes.size() * 32);

            List<Integer> codeOffsets = new ArrayList<>();
            int codeCount = 0;
            for (Method method : methods) {
                if (!method.declared || method.code == null) continue;
                codeCount++;
                align();
                method.codeOffset = out.size();
                codeOffsets.add(method.codeOffset);
                out.bytes(method.code);
            }
            List<Integer> classDataOffsets = new ArrayList<>();
            for (Clazz clazz : classes) {
                classDataOffsets.add(out.size());
                writeClassData(clazz);
            }
            // Every type list (proto parameters and class interfaces) lives in one table, each
            // entry padded to four bytes so the items stay contiguous for the map.
            int[] protoParams = new int[protos.size()];
            int[] classInterfaces = new int[classes.size()];
            int typeListCount = 0;
            int firstTypeList = -1;
            for (Proto proto : protos) {
                protoParams[proto.index] = 0;
                if (proto.params.isEmpty()) continue;
                align();
                if (firstTypeList < 0) firstTypeList = out.size();
                typeListCount++;
                protoParams[proto.index] = out.size();
                out.u32(proto.params.size());
                for (String param : proto.params) out.u16(type(param));
                if ((proto.params.size() & 1) != 0) out.u16(0);
            }
            for (int i = 0; i < classes.size(); i++) {
                Clazz clazz = classes.get(i);
                classInterfaces[i] = 0;
                if (clazz.interfaces.isEmpty()) continue;
                align();
                if (firstTypeList < 0) firstTypeList = out.size();
                typeListCount++;
                classInterfaces[i] = out.size();
                out.u32(clazz.interfaces.size());
                for (String iface : clazz.interfaces) out.u16(type(iface));
                if ((clazz.interfaces.size() & 1) != 0) out.u16(0);
            }
            int stringDataOff = out.size();
            int[] stringOffsets = new int[strings.size()];
            for (int i = 0; i < strings.size(); i++) {
                stringOffsets[i] = out.size();
                writeUleb(strings.get(i).length());
                out.bytes(mutf8(strings.get(i)));
                out.write(0);
            }
            int dataOff = stringDataOff;
            align();
            int mapOff = out.size();
            List<int[]> map = new ArrayList<>();
            map.add(new int[]{0x0000, 1, 0});
            map.add(new int[]{0x0001, strings.size(), stringIdsOff});
            map.add(new int[]{0x0002, types.size(), typeIdsOff});
            map.add(new int[]{0x0003, protos.size(), protoIdsOff});
            if (!fields.isEmpty()) map.add(new int[]{0x0004, fields.size(), fieldIdsOff});
            map.add(new int[]{0x0005, methods.size(), methodIdsOff});
            map.add(new int[]{0x0006, classes.size(), classDefsOff});
            if (!classDataOffsets.isEmpty()) {
                map.add(new int[]{0x2000, classes.size(), classDataOffsets.get(0)});
            }
            if (codeCount > 0) {
                int firstCode = Integer.MAX_VALUE;
                for (Method method : methods) {
                    if (method.declared && method.code != null) {
                        firstCode = Math.min(firstCode, method.codeOffset);
                    }
                }
                map.add(new int[]{0x2001, codeCount, firstCode});
            }
            if (typeListCount > 0) {
                map.add(new int[]{0x1001, typeListCount, firstTypeList});
            }
            map.add(new int[]{0x2002, strings.size(), stringDataOff});
            map.add(new int[]{0x1000, 1, mapOff});
            map.sort((a, b) -> Integer.compare(a[2], b[2]));
            out.u32(map.size());
            for (int[] item : map) {
                out.u16(item[0]);
                out.u16(0);
                out.u32(item[1]);
                out.u32(item[2]);
            }
            align();

            byte[] dex = out.toByteArray();
            java.nio.ByteBuffer buffer = java.nio.ByteBuffer.wrap(dex)
                    .order(java.nio.ByteOrder.LITTLE_ENDIAN);
            buffer.put(0, (byte) 'd');
            buffer.put(1, (byte) 'e');
            buffer.put(2, (byte) 'x');
            buffer.put(3, (byte) '\n');
            buffer.put(4, (byte) '0');
            buffer.put(5, (byte) '3');
            buffer.put(6, (byte) '5');
            buffer.put(7, (byte) 0);
            buffer.putInt(32, dex.length);
            buffer.putInt(36, 112);
            buffer.putInt(40, 0x12345678);
            buffer.putInt(52, mapOff);
            buffer.putInt(56, strings.size());
            buffer.putInt(60, stringIdsOff);
            buffer.putInt(64, types.size());
            buffer.putInt(68, typeIdsOff);
            buffer.putInt(72, protos.size());
            buffer.putInt(76, protoIdsOff);
            buffer.putInt(80, fields.size());
            buffer.putInt(84, fieldIdsOff);
            buffer.putInt(88, methods.size());
            buffer.putInt(92, methodIdsOff);
            buffer.putInt(96, classes.size());
            buffer.putInt(100, classDefsOff);
            buffer.putInt(104, dex.length - dataOff);
            buffer.putInt(108, dataOff);
            for (int i = 0; i < strings.size(); i++) {
                buffer.putInt(stringIdsOff + i * 4, stringOffsets[i]);
            }
            for (int i = 0; i < types.size(); i++) {
                buffer.putInt(typeIdsOff + i * 4, string(types.get(i)));
            }
            for (Proto proto : protos) {
                int at = protoIdsOff + proto.index * 12;
                buffer.putInt(at, string(proto.shorty()));
                buffer.putInt(at + 4, type(proto.returns));
                buffer.putInt(at + 8, protoParams[proto.index]);
            }
            for (FieldDef field : fields) {
                int at = fieldIdsOff + field.index * 8;
                buffer.putShort(at, (short) type(field.clazz));
                buffer.putShort(at + 2, (short) type(field.type));
                buffer.putInt(at + 4, string(field.name));
            }
            for (Method method : methods) {
                int at = methodIdsOff + method.index * 8;
                buffer.putShort(at, (short) type(method.clazz));
                buffer.putShort(at + 2, (short) protoOf(method).index);
                buffer.putInt(at + 4, string(method.name));
            }
            for (int i = 0; i < classes.size(); i++) {
                Clazz clazz = classes.get(i);
                int at = classDefsOff + i * 32;
                buffer.putInt(at, type(clazz.name));
                buffer.putInt(at + 4, clazz.access);
                buffer.putInt(at + 8, type(clazz.superName));
                buffer.putInt(at + 12, classInterfaces[i]);
                buffer.putInt(at + 16, sourceFile == null ? -1 : string(sourceFile));
                buffer.putInt(at + 20, 0);
                buffer.putInt(at + 24, classDataOffsets.get(i));
                buffer.putInt(at + 28, 0);
            }
            try {
                java.security.MessageDigest sha1 =
                        java.security.MessageDigest.getInstance("SHA-1");
                sha1.update(dex, 32, dex.length - 32);
                System.arraycopy(sha1.digest(), 0, dex, 12, 20);
            } catch (Exception impossible) {
                fail("SHA-1 is not available on this device.");
                return null;
            }
            java.util.zip.Adler32 adler = new java.util.zip.Adler32();
            adler.update(dex, 12, dex.length - 12);
            buffer.putInt(8, (int) adler.getValue());
            return dex;
        }

        private void writeClassData(Clazz clazz) {
            List<FieldDef> instance = new ArrayList<>(), statics = new ArrayList<>();
            for (FieldDef field : clazz.fields) {
                if (!field.declared) continue;
                if ((field.access & ACC_STATIC) != 0) statics.add(field);
                else instance.add(field);
            }
            List<Method> direct = new ArrayList<>(), virtual = new ArrayList<>();
            for (Method method : clazz.methods) {
                boolean isDirect = (method.access & ACC_STATIC) != 0
                        || (method.access & ACC_PRIVATE) != 0
                        || method.name.equals("<init>") || method.name.equals("<clinit>");
                (isDirect ? direct : virtual).add(method);
            }
            statics.sort((a, b) -> Integer.compare(a.index, b.index));
            instance.sort((a, b) -> Integer.compare(a.index, b.index));
            direct.sort((a, b) -> Integer.compare(a.index, b.index));
            virtual.sort((a, b) -> Integer.compare(a.index, b.index));
            writeUleb(statics.size());
            writeUleb(instance.size());
            writeUleb(direct.size());
            writeUleb(virtual.size());
            int previous = 0;
            for (FieldDef field : statics) {
                writeUleb(field.index - previous);
                previous = field.index;
                writeUleb(field.access);
            }
            previous = 0;
            for (FieldDef field : instance) {
                writeUleb(field.index - previous);
                previous = field.index;
                writeUleb(field.access);
            }
            previous = 0;
            for (Method method : direct) {
                writeUleb(method.index - previous);
                previous = method.index;
                writeUleb(method.access);
                writeUleb(method.codeOffset);
            }
            previous = 0;
            for (Method method : virtual) {
                writeUleb(method.index - previous);
                previous = method.index;
                writeUleb(method.access);
                writeUleb(method.codeOffset);
            }
        }

        private void writeUleb(int value) {
            int v = value;
            do {
                int b = v & 0x7F;
                v >>>= 7;
                out.write(v != 0 ? b | 0x80 : b);
            } while (v != 0);
        }

        private void align() {
            while (out.size() % 4 != 0) out.write(0);
        }

        private void fail(String message) {
            if (result.error.isEmpty()) result.error = message;
        }

        static String pretty(String type) {
            String name = type;
            if (name.startsWith("L") && name.endsWith(";")) {
                name = name.substring(1, name.length() - 1);
            }
            return name.replace('/', '.');
        }

        static String typeOf(String text) {
            String name = text.trim();
            if (name.isEmpty()) return "V";
            if (name.endsWith("[]")) return "[" + typeOf(name.substring(0, name.length() - 2));
            switch (name) {
                case "void":
                    return "V";
                case "boolean":
                    return "Z";
                case "byte":
                    return "B";
                case "short":
                    return "S";
                case "char":
                    return "C";
                case "int":
                    return "I";
                case "long":
                    return "J";
                case "float":
                    return "F";
                case "double":
                    return "D";
                case "String":
                    return "Ljava/lang/String;";
                case "Object":
                    return "Ljava/lang/Object;";
                default:
                    if (name.length() == 1 && "VIZBSCJFD".contains(name)) return name;
                    if (name.startsWith("L") || name.startsWith("[")) {
                        return name.replace('.', '/');
                    }
                    return "L" + name.replace('.', '/') + ";";
            }
        }

        static String shorty(String type) {
            if (type.isEmpty()) return "V";
            char first = type.charAt(0);
            return first == 'L' || first == '[' ? "L" : String.valueOf(first);
        }

        private static String strip(String line) {
            boolean quoted = false;
            for (int i = 0; i < line.length() - 1; i++) {
                char c = line.charAt(i);
                if (c == '"' && (i == 0 || line.charAt(i - 1) != '\\')) quoted = !quoted;
                if (!quoted && c == '/' && line.charAt(i + 1) == '/') return line.substring(0, i);
            }
            return line;
        }

        static byte[] mutf8(String value) {
            ByteArrayOutputStream out = new ByteArrayOutputStream(value.length());
            for (int i = 0; i < value.length(); i++) {
                char c = value.charAt(i);
                if (c != 0 && c < 0x80) {
                    out.write(c);
                } else if (c < 0x800) {
                    out.write(0xC0 | (c >> 6));
                    out.write(0x80 | (c & 0x3F));
                } else {
                    out.write(0xE0 | (c >> 12));
                    out.write(0x80 | ((c >> 6) & 0x3F));
                    out.write(0x80 | (c & 0x3F));
                }
            }
            return out.toByteArray();
        }

        /** Everything after the first register list or the first space. */
        /** The reference part of an instruction: everything from the first L or [ on. */
        static String afterRegisters(String text) {
            int close = text.indexOf('}');
            String rest = close >= 0 ? text.substring(close + 1) : text;
            int start = -1;
            for (int i = 0; i < rest.length(); i++) {
                char c = rest.charAt(i);
                if (c == 'L' || c == '[') {
                    start = i;
                    break;
                }
                if (c == '"') { // skip a string literal
                    int end = rest.indexOf('"', i + 1);
                    i = end < 0 ? rest.length() : end;
                }
            }
            if (start < 0) return "";
            String symbol = rest.substring(start).trim();
            while (symbol.endsWith(",") || symbol.endsWith(" ")) {
                symbol = symbol.substring(0, symbol.length() - 1).trim();
            }
            return symbol;
        }

        static String unquote(String text) {
            String value = text.trim();
            int first = value.indexOf('"');
            int last = value.lastIndexOf('"');
            if (first >= 0 && last > first) value = value.substring(first + 1, last);
            return value.replace("\\n", "\n").replace("\\t", "\t").replace("\\\"", "\"");
        }
    }

    // ------------------------------------------------------------- model

    private static final int ACC_PUBLIC = 0x0001, ACC_PRIVATE = 0x0002, ACC_PROTECTED = 0x0004,
            ACC_STATIC = 0x0008, ACC_FINAL = 0x0010, ACC_SYNCHRONIZED = 0x0020,
            ACC_VOLATILE = 0x0040, ACC_TRANSIENT = 0x0080, ACC_CONSTRUCTOR = 0x10000;

    private static final class Clazz {
        final String name;
        String superName = "Ljava/lang/Object;";
        final int access = ACC_PUBLIC;
        final List<String> interfaces = new ArrayList<>();
        final List<FieldDef> fields = new ArrayList<>();
        final List<Method> methods = new ArrayList<>();

        Clazz(String name) {
            this.name = name;
        }
    }

    private static final class FieldDef {
        String clazz;
        String name;
        String type;
        int access = ACC_PUBLIC;
        int index;
        boolean declared = true;

        String key() {
            return clazz + "." + name + ":" + type;
        }
    }

    private static final class Method {
        String clazz;
        String name;
        String returns = "V";
        final List<String> params = new ArrayList<>();
        int access = ACC_PUBLIC;
        final List<SourceLine> lines = new ArrayList<>();
        boolean declared = true;
        byte[] code;
        int codeOffset;
        int index;

        String paramsText() {
            StringBuilder out = new StringBuilder();
            for (String param : params) out.append(param);
            return out.toString();
        }

        String protoKey() {
            return "(" + paramsText() + ")" + returns;
        }

        String key() {
            return clazz + "." + name + protoKey();
        }
    }

    private static final class Proto {
        final String returns;
        final List<String> params = new ArrayList<>();
        int index;

        Proto(Method method) {
            this.returns = method.returns;
            this.params.addAll(method.params);
        }

        String shorty() {
            StringBuilder out = new StringBuilder(Forge.shorty(returns));
            for (String param : params) out.append(Forge.shorty(param));
            return out.toString();
        }
    }

    private static final class SourceLine {
        final int number;
        final String text;

        SourceLine(int number, String text) {
            this.number = number;
            this.text = text;
        }
    }

    /** A growable byte buffer. */
    private static final class Bytes {
        private byte[] data = new byte[4096];
        private int length;

        int size() {
            return length;
        }

        void write(int value) {
            if (length == data.length) grow(1);
            data[length++] = (byte) value;
        }

        void bytes(byte[] value) {
            if (length + value.length > data.length) grow(value.length);
            System.arraycopy(value, 0, data, length, value.length);
            length += value.length;
        }

        void u16(int value) {
            write(value & 0xFF);
            write((value >>> 8) & 0xFF);
        }

        void u32(int value) {
            write(value & 0xFF);
            write((value >>> 8) & 0xFF);
            write((value >>> 16) & 0xFF);
            write((value >>> 24) & 0xFF);
        }

        void zeros(int count) {
            if (length + count > data.length) grow(count);
            length += count;
        }

        private void grow(int extra) {
            byte[] bigger = new byte[Math.max(data.length * 2, length + extra + 64)];
            System.arraycopy(data, 0, bigger, 0, length);
            data = bigger;
        }

        byte[] toByteArray() {
            byte[] out = new byte[length];
            System.arraycopy(data, 0, out, 0, length);
            return out;
        }
    }

    /** Assembles one method
's instructions into a code_item. */
    private static final class Assembler {
        private final Method method;
        private final Forge forge;
        String error = "";

        Assembler(Method method, Forge forge) {
            this.method = method;
            this.forge = forge;
        }

        private static final class Insn {
            int format;
            int opcode;
            int[] regs = new int[5];
            int count;
            long literal;
            String target = "";
            String symbol = "";
            int width;
            int address;
            int line;
            int index;
        }

        byte[] run() {
            List<Insn> insns = new ArrayList<>();
            Map<String, Integer> labels = new LinkedHashMap<>();
            int registers = 0;
            int address = 0;
            for (SourceLine line : method.lines) {
                String text = line.text.trim();
                if (text.endsWith(":")) {
                    labels.put(text.substring(0, text.length() - 1).trim()
                            .toLowerCase(Locale.ROOT), address);
                    continue;
                }
                if (text.toLowerCase(Locale.ROOT).startsWith(".registers ")) {
                    try {
                        registers = Integer.parseInt(text.substring(11).trim());
                    } catch (NumberFormatException bad) {
                        error = "Line " + line.number + ": .registers needs a number.";
                        return null;
                    }
                    continue;
                }
                if (text.startsWith(".")) continue; // other directives are ignored
                Insn insn = parse(line);
                if (insn == null) return null;
                insn.address = address;
                address += insn.width;
                insns.add(insn);
            }
            int insSize = method.params.size() + ((method.access & ACC_STATIC) != 0 ? 0 : 1);
            if (registers == 0) registers = estimate(insns, insSize);
            if (registers > 255) {
                error = "Method " + method.name + " needs " + registers
                        + " registers; one code item holds at most 255. Split it up.";
                return null;
            }
            if (registers < insSize) {
                error = "Method " + method.name + ": .registers (" + registers + ") is smaller "
                        + "than its " + insSize + " parameters.";
                return null;
            }
            int locals = registers - insSize;
            for (Insn insn : insns) {
                for (int i = 0; i < insn.count; i++) {
                    int raw = insn.regs[i];
                    if (raw >= locals) {
                        error = "Line " + insn.line + ": v" + raw + " does not exist. With "
                                + ".registers " + registers + " and " + insSize
                                + " parameter(s), the locals are v0"
                                + (locals > 1 ? " to v" + (locals - 1) : "")
                                + " and the parameters are at the top.";
                        return null;
                    }
                }
            }
            Bytes units = new Bytes();
            for (Insn insn : insns) {
                if (!emit(units, insn, labels, registers, insSize)) return null;
            }
            Bytes code = new Bytes();
            code.u16(registers);
            code.u16(insSize);
            code.u16(0);
            code.u16(0);
            code.u32(0);
            code.u32(units.size() / 2);
            code.bytes(units.toByteArray());
            while (code.size() % 4 != 0) code.write(0);
            return code.toByteArray();
        }

        /**
         * Works out how many registers the method needs when the file does not say. Parameters
         * sit at the top, so the locals are added above their count — otherwise p0 and a local
         * would land in the same register.
         */
        private int estimate(List<Insn> insns, int insSize) {
            int locals = 0;
            for (Insn insn : insns) {
                for (int i = 0; i < insn.count; i++) {
                    int raw = insn.regs[i];
                    if (raw >= 0) locals = Math.max(locals, raw + 1);
                }
            }
            return Math.min(insSize + locals, 255);
        }

        private Insn parse(SourceLine line) {
            String text = line.text;
            int space = text.indexOf(' ');
            String name = (space < 0 ? text : text.substring(0, space)).toLowerCase(Locale.ROOT);
            String rest = space < 0 ? "" : text.substring(space + 1).trim();
            int[] spec = OPCODES.get(name);
            if (spec == null) {
                error = "Line " + line.number + ": '" + name + "' is not an instruction this "
                        + "compiler knows. It accepts the standard names, for example "
                        + "const, const-string, invoke-static, add-int, if-eqz, goto and return.";
                return null;
            }
            Insn insn = new Insn();
            insn.format = spec[0];
            insn.opcode = spec[1];
            insn.symbol = text;
            insn.line = line.number;
            try {
                switch (insn.format) {
                    case F_NONE:
                        insn.width = 1;
                        break;
                    case F_11X:
                        insn.regs[0] = reg(rest);
                        insn.count = 1;
                        insn.width = 1;
                        break;
                    case F_12X: {
                        String[] args = split(rest);
                        insn.regs[0] = reg(args[0]);
                        insn.regs[1] = reg(args[1]);
                        insn.count = 2;
                        insn.width = 1;
                        break;
                    }
                    case F_11N: {
                        String[] args = split(rest);
                        insn.regs[0] = reg(args[0]);
                        insn.count = 1;
                        insn.literal = literal(args[1]);
                        insn.width = 1;
                        break;
                    }
                    case F_21S:
                    case F_22S:
                    case F_22B: {
                        String[] args = split(rest);
                        insn.regs[0] = reg(args[0]);
                        insn.count = 1;
                        if (insn.format == F_21S) {
                            insn.literal = literal(args[1]);
                        } else {
                            insn.regs[1] = reg(args[1]);
                            insn.count = 2;
                            insn.literal = literal(args[2]);
                        }
                        insn.width = 2;
                        break;
                    }
                    case F_31I:
                    case F_51L:
                    case F_21H: {
                        String[] args = split(rest);
                        insn.regs[0] = reg(args[0]);
                        insn.count = 1;
                        insn.literal = literal(args[1]);
                        insn.width = insn.format == F_51L ? 4 : insn.format == F_31I ? 3 : 2;
                        break;
                    }
                    case F_21C_STRING:
                    case F_31C_STRING: {
                        String[] args = split(rest);
                        insn.regs[0] = reg(args[0]);
                        insn.count = 1;
                        insn.symbol = args[1];
                        insn.width = insn.format == F_31C_STRING ? 3 : 2;
                        break;
                    }
                    case F_21C_TYPE: {
                        String[] args = split(rest);
                        insn.regs[0] = reg(args[0]);
                        insn.count = 1;
                        insn.symbol = args[1];
                        insn.width = 2;
                        break;
                    }
                    case F_22C_TYPE: {
                        String[] args = split(rest);
                        insn.regs[0] = reg(args[0]);
                        insn.regs[1] = reg(args[1]);
                        insn.count = 2;
                        insn.symbol = args[2];
                        insn.width = 2;
                        break;
                    }
                    case F_21C_FIELD:
                    case F_22C_FIELD: {
                        int open = rest.indexOf('{');
                        int close = rest.indexOf('}', open + 1);
                        String field = rest;
                        if (open >= 0 && close > open) {
                            String list = rest.substring(open + 1, close).trim();
                            String[] args = list.split(",");
                            for (int i = 0; i < args.length && i < 2; i++) insn.regs[i] = reg(args[i]);
                            insn.count = Math.min(args.length, 2);
                            field = symbolOf(rest.substring(close + 1));
                        } else {
                            // smali order: iput <value>, <object>, <field>  /  iget <dest>, <object>, <field>
                            String[] args = split(rest);
                            insn.regs[0] = reg(args[0]);
                            insn.count = 1;
                            if (insn.format == F_22C_FIELD && args.length >= 3) {
                                insn.regs[1] = reg(args[1]);
                                insn.count = 2;
                                field = args[2].trim();
                            } else {
                                field = args[args.length - 1];
                            }
                        }
                        insn.symbol = field;
                        insn.width = 2;
                        break;
                    }
                    case F_35C_METHOD:
                    case F_35C_TYPE: {
                        int open = rest.indexOf('{');
                        int close = rest.indexOf('}', open + 1);
                        if (open < 0 || close < 0) {
                            error = "Line " + line.number + ": invoke and filled-new-array take "
                                    + "a register list in braces, like {v0, v1}.";
                            return null;
                        }
                        String list = rest.substring(open + 1, close).trim();
                        if (!list.isEmpty()) {
                            String[] args = list.split(",");
                            if (args.length > 5) {
                                error = "Line " + line.number + ": an invoke holds at most five "
                                        + "registers; use the /range form for more.";
                                return null;
                            }
                            for (int i = 0; i < args.length; i++) insn.regs[i] = reg(args[i]);
                            insn.count = args.length;
                        }
                        insn.symbol = symbolOf(rest.substring(close + 1));
                        insn.width = 3;
                        break;
                    }
                    case F_3RC_METHOD: {
                        int open = rest.indexOf('{');
                        int close = rest.indexOf('}', open + 1);
                        if (open < 0 || close < 0) {
                            error = "Line " + line.number + ": the /range form takes {v0 .. v3}.";
                            return null;
                        }
                        String list = rest.substring(open + 1, close).trim();
                        int first = 0, count = 0;
                        if (!list.isEmpty()) {
                            int dots = list.indexOf("..");
                            if (dots > 0) {
                                first = reg(list.substring(0, dots));
                                count = reg(list.substring(dots + 2)) - first + 1;
                            } else {
                                String[] args = list.split(",");
                                first = reg(args[0]);
                                count = args.length;
                            }
                        }
                        if (count > 255) {
                            error = "Line " + line.number + ": a /range call holds at most 255 "
                                    + "registers.";
                            return null;
                        }
                        insn.regs[0] = first;
                        insn.count = count;
                        insn.symbol = symbolOf(rest.substring(close + 1));
                        insn.width = 3;
                        break;
                    }
                    case F_10T:
                    case F_20T:
                    case F_30T:
                        insn.target = rest.trim().toLowerCase(Locale.ROOT);
                        insn.width = insn.format == F_10T ? 1 : insn.format == F_20T ? 2 : 3;
                        break;
                    case F_23X: {
                        String[] args = split(rest);
                        for (int i = 0; i < 3; i++) insn.regs[i] = reg(args[i]);
                        insn.count = 3;
                        insn.width = 2;
                        break;
                    }
                    case F_22T:
                    case F_21T: {
                        String[] args = split(rest);
                        insn.regs[0] = reg(args[0]);
                        insn.count = 1;
                        if (insn.format == F_22T) {
                            insn.regs[1] = reg(args[1]);
                            insn.count = 2;
                            insn.target = args[2].trim().toLowerCase(Locale.ROOT);
                        } else {
                            insn.target = args[1].trim().toLowerCase(Locale.ROOT);
                        }
                        insn.width = 2;
                        break;
                    }
                    default:
                        error = "Line " + line.number + ": this build cannot encode " + name + ".";
                        return null;
                }
            } catch (IndexOutOfBoundsException wrong) {
                error = "Line " + line.number + ": '" + text + "' needs more operands.";
                return null;
            } catch (NumberFormatException bad) {
                error = "Line " + line.number + ": '" + text + "' has an operand that is not a "
                        + "number or a v/p register.";
                return null;
            }
            return insn;
        }

        /** v0..v255, or p0..pN counted from the end of the register file. */
        private int reg(String text) {
            String value = text.trim();
            if (value.startsWith("v")) return Integer.parseInt(value.substring(1));
            if (value.startsWith("p")) return -(Integer.parseInt(value.substring(1)) + 1);
            return Integer.parseInt(value);
        }

        private long literal(String text) {
            String value = text.trim();
            if (value.startsWith("#")) value = value.substring(1);
            boolean negative = value.startsWith("-");
            if (negative) value = value.substring(1);
            long parsed;
            if (value.startsWith("0x") || value.startsWith("0X")) {
                parsed = Long.parseLong(value.substring(2), 16);
            } else {
                parsed = Long.parseLong(value);
            }
            return negative ? -parsed : parsed;
        }

        private static String[] split(String rest) {
            String[] args = rest.split(",");
            for (int i = 0; i < args.length; i++) args[i] = args[i].trim();
            return args;
        }

        /** Drops the comma smali puts between a register list and the reference. */
        static String symbolOf(String text) {
            String value = text.trim();
            while (value.startsWith(",")) value = value.substring(1).trim();
            return value;
        }

        private int resolve(int raw, int registers, int insSize) {
            if (raw >= 0) return raw;
            return registers - insSize + (-raw - 1);
        }

        private boolean emit(Bytes out, Insn insn, Map<String, Integer> labels, int registers,
                             int insSize) {
            int[] r = new int[5];
            for (int i = 0; i < insn.count; i++) r[i] = resolve(insn.regs[i], registers, insSize);
            switch (insn.format) {
                case F_NONE:
                    out.u16(insn.opcode);
                    return true;
                case F_11X:
                    out.u16(insn.opcode | (r[0] << 8));
                    return true;
                case F_12X:
                    out.u16(insn.opcode | (r[0] << 8) | (r[1] << 12));
                    return true;
                case F_11N:
                    out.u16(insn.opcode | (r[0] << 8) | (((int) insn.literal & 0xF) << 12));
                    return true;
                case F_21S:
                    out.u16(insn.opcode | (r[0] << 8));
                    out.u16((int) insn.literal);
                    return true;
                case F_31I:
                    out.u16(insn.opcode | (r[0] << 8));
                    out.u32((int) insn.literal);
                    return true;
                case F_51L:
                    out.u16(insn.opcode | (r[0] << 8));
                    out.u32((int) insn.literal);
                    out.u32((int) (insn.literal >>> 32));
                    return true;
                case F_21H:
                    out.u16(insn.opcode | (r[0] << 8));
                    out.u16((int) (insn.literal >>> 16));
                    return true;
                case F_21C_STRING:
                case F_21C_TYPE:
                case F_21C_FIELD: {
                    int index;
                    if (insn.format == F_21C_STRING) index = forge.string(Forge.unquote(insn.symbol));
                    else if (insn.format == F_21C_TYPE) {
                        index = forge.type(Forge.typeOf(Forge.unquote(insn.symbol)));
                    } else {
                        index = fieldIndex(insn);
                        if (index < 0) return false;
                    }
                    out.u16(insn.opcode | (r[0] << 8));
                    out.u16(index);
                    return true;
                }
                case F_31C_STRING:
                    out.u16(insn.opcode | (r[0] << 8));
                    out.u32(forge.string(Forge.unquote(insn.symbol)));
                    return true;
                case F_22C_TYPE:
                    out.u16(insn.opcode | (r[0] << 8) | (r[1] << 12));
                    out.u16(forge.type(Forge.typeOf(Forge.unquote(insn.symbol))));
                    return true;
                case F_22C_FIELD: {
                    int index = fieldIndex(insn);
                    if (index < 0) return false;
                    out.u16(insn.opcode | (r[0] << 8) | (r[1] << 12));
                    out.u16(index);
                    return true;
                }
                case F_23X:
                    out.u16(insn.opcode | (r[0] << 8));
                    out.u16(r[1] | (r[2] << 8));
                    return true;
                case F_22S: // B|A|op CCCC — two four-bit registers, one 16-bit literal
                    out.u16(insn.opcode | (r[0] << 8) | (r[1] << 12));
                    out.u16((int) insn.literal);
                    return true;
                case F_22B: // AA|op CC|BB — 8-bit destination, 8-bit source, 8-bit literal
                    out.u16(insn.opcode | (r[0] << 8));
                    out.u16(r[1] | (((int) insn.literal & 0xFF) << 8));
                    return true;
                case F_35C_METHOD:
                case F_35C_TYPE: {
                    int index;
                    if (insn.format == F_35C_METHOD) {
                        index = methodIndex(insn);
                        if (index < 0) return false;
                    } else {
                        index = forge.type(Forge.typeOf(Forge.unquote(insn.symbol)));
                    }
                    out.u16(insn.opcode | (insn.count << 12));
                    out.u16(index);
                    int g = (insn.count > 0 ? r[0] : 0) | ((insn.count > 1 ? r[1] : 0) << 4)
                            | ((insn.count > 2 ? r[2] : 0) << 8)
                            | ((insn.count > 3 ? r[3] : 0) << 12);
                    out.u16(g);
                    return true;
                }
                case F_3RC_METHOD: {
                    int index = methodIndex(insn);
                    if (index < 0) return false;
                    out.u16(insn.opcode | (insn.count << 8));
                    out.u16(index);
                    out.u16(insn.regs[0] >= 0 ? insn.regs[0]
                            : resolve(insn.regs[0], registers, insSize));
                    return true;
                }
                case F_10T:
                case F_20T:
                case F_30T: {
                    Integer target = labels.get(insn.target);
                    if (target == null) {
                        error = "Line " + insn.line + ": there is no label '" + insn.target + ":'.";
                        return false;
                    }
                    int offset = target - insn.address;
                    if (insn.format == F_10T) {
                        if (offset > 127 || offset < -128) {
                            error = "Line " + insn.line + ": '" + insn.target + "' is too far for "
                                    + "a short goto; use goto/16.";
                            return false;
                        }
                        out.u16(insn.opcode | ((offset & 0xFF) << 8));
                        return true;
                    }
                    if (insn.format == F_20T) {
                        out.u16(insn.opcode);
                        out.u16(offset & 0xFFFF);
                        return true;
                    }
                    out.u16(insn.opcode);
                    out.u32(offset);
                    return true;
                }
                case F_22T:
                case F_21T: {
                    Integer target = labels.get(insn.target);
                    if (target == null) {
                        error = "Line " + insn.line + ": there is no label '" + insn.target + ":'.";
                        return false;
                    }
                    int offset = target - insn.address;
                    // 21t: AA|op, then a signed 16-bit offset.
                    // 22t: B|A|op, then the same 16-bit offset.
                    if (insn.format == F_22T) out.u16(insn.opcode | (r[0] << 8) | (r[1] << 12));
                    else out.u16(insn.opcode | (r[0] << 8));
                    out.u16(offset & 0xFFFF);
                    return true;
                }
                default:
                    error = "Line " + insn.line + ": this instruction cannot be encoded.";
                    return false;
            }
        }

        /**
         * Resolves a field reference. A name this file declares wins; anything else is linked to
         * the class the device already has, which is what lets a compiled method call into the
         * Android framework (or into any other app code it can reach).
         */
        private int fieldIndex(Insn insn) {
            FieldDef field = forge.field(insn.symbol);
            if (field == null) {
                forge.externalField(insn.symbol);
                field = forge.field(insn.symbol);
            }
            if (field == null) {
                error = "Line " + insn.line + ": '" + insn.symbol + "' is not a field reference. "
                        + "Write it as Lowner;->name:Ltype;";
                return -1;
            }
            return field.index;
        }

        private int methodIndex(Insn insn) {
            Method found = forge.method(insn.symbol);
            if (found == null) {
                forge.externalMethod(insn.symbol);
                found = forge.method(insn.symbol);
            }
            if (found == null) {
                error = "Line " + insn.line + ": '" + insn.symbol + "' is not a method reference. "
                        + "Write it as Lowner;->name(args)ret";
                return -1;
            }
            return found.index;
        }
    }
}
