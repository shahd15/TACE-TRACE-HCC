import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useLocation, Link } from "wouter";
import { useCreateSession } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ArrowLeft, Loader2 } from "lucide-react";

const formSchema = z.object({
  patientId: z.string().min(1, "Patient ID is required"),
  patientName: z.string().optional(),
  scanType: z.enum(["DICOM", "NIfTI", "synthetic"]).default("DICOM"),
  notes: z.string().optional(),
});

export default function NewSession() {
  const [, setLocation] = useLocation();
  const createSession = useCreateSession();

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      patientId: "",
      patientName: "",
      scanType: "DICOM",
      notes: "",
    },
  });

  function onSubmit(values: z.infer<typeof formSchema>) {
    createSession.mutate(
      { data: values },
      {
        onSuccess: (session) => {
          setLocation(`/sessions/${session.id}`);
        },
      },
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-8 md:py-10 space-y-6">
      <div>
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs font-medium text-[#64748B] hover:text-[#111827] transition-colors duration-150"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
          Back to Sessions
        </Link>
      </div>

      <header className="border-b border-[#E2E8F0] pb-4">
        <h1 className="text-xl font-semibold tracking-[-0.02em] text-[#111827]">
          New Planning Session
        </h1>
      </header>

      <div className="rounded-none border border-[#E2E8F0] bg-white p-6">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <FormField
                control={form.control}
                name="patientId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-medium text-[#111827]">
                      Patient ID *
                    </FormLabel>
                    <FormControl>
                      <Input
                        placeholder="e.g. PT-10023"
                        className="border-[#E2E8F0] bg-white text-[#111827] font-mono text-sm focus-visible:ring-[#1D4ED8]"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="patientName"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-medium text-[#111827]">
                      Patient Name
                    </FormLabel>
                    <FormControl>
                      <Input
                        placeholder=""
                        className="border-[#E2E8F0] bg-white text-[#111827] text-sm focus-visible:ring-[#1D4ED8]"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="scanType"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-medium text-[#111827]">
                    Modality
                  </FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger className="border-[#E2E8F0] bg-white text-[#111827] focus:ring-[#1D4ED8]">
                        <SelectValue placeholder="Select modality" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent className="border-[#E2E8F0] bg-white text-[#111827]">
                      <SelectItem value="DICOM">DICOM</SelectItem>
                      <SelectItem value="NIfTI">NIfTI</SelectItem>
                      <SelectItem value="synthetic">Calibration Phantom</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="notes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-medium text-[#111827]">
                    Clinical Notes
                  </FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="Couinaud segment, feeding arteries, prior embolization"
                      className="min-h-[100px] border-[#E2E8F0] bg-white text-[#111827] text-sm focus-visible:ring-[#1D4ED8]"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#E2E8F0]">
              <Button variant="outline" size="sm" type="button" asChild>
                <Link href="/">Cancel</Link>
              </Button>
              <Button size="sm" type="submit" disabled={createSession.isPending}>
                {createSession.isPending && (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" strokeWidth={1.5} />
                )}
                Create Session
              </Button>
            </div>
          </form>
        </Form>
      </div>
    </div>
  );
}
